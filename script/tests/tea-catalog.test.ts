import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { customers, orders, products, productCategories } from '../../shared/schema';
import { mixShortages, newMixShortages } from '../../shared/mix-minimum';
import { buildOfferList, offerText } from '../../shared/offer-list';
import { createTeaCatalog, TeaCatalogError } from '../../server/tea-catalog';
import { confirmCustomerOrder, OrderConfirmationError } from '../../server/order-confirmation';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'knit-tea-'));
const { db, sqlite, storage, seedProductCategories, seedEquipmentCategories } = await import('../../server/storage');
const test = (name: string, fn: () => void) => { fn(); console.log(`PASS ${name}`); };
try {
  seedProductCategories(); seedEquipmentCategories();
  const before = await storage.listProductCategories();
  const bean = await storage.createProduct({ name: '시험 원두 1kg', category: 'blend', price: 32000, available: 1 });
  const customer = db.insert(customers).values({ email: 'fixture@example.invalid', password: 'x', businessName: '시험 카페', managerName: '가상', phone: '000', defaultAddress: '시험 주소', createdAt: 1 }).returning().get();
  const tea = createTeaCatalog(sqlite, () => 1);
  const all = () => db.select().from(products).all();
  const bySku = (sku: string) => tea.list().items.find(i => i.sku === sku)!;

  test('조회는 아무것도 만들지 않는다', () => {
    assert.deepEqual(tea.list().items.map(i => [i.sku, i.price, i.state]), [
      ['som-200', 52000, 'none'], ['mosi-200', 48000, 'none'], ['bidan-200', 90000, 'none'],
      ['som-30', 10500, 'none'], ['mosi-30', 9000, 'none'], ['bidan-30', 16500, 'none']]);
    assert.equal(all().length, 1);
  });
  test('같은 이름이 이미 있으면 하나도 만들지 않는다', () => {
    const clash = db.insert(products).values({ name: '테니타 비단 BIDAN 30g', category: 'blend', price: 1 } as any).returning().get();
    assert.throws(() => tea.run('register'), TeaCatalogError);
    assert.equal(all().length, 2);
    assert.equal(db.select().from(productCategories).all().length, before.length);
    db.delete(products).where(eq(products.id, clash.id)).run();
  });
  test('한 번에 6개를 등록하고 다시 눌러도 늘지 않는다', () => {
    assert.equal(tea.run('register'), 6);
    assert.equal(tea.run('register'), 0);
    assert.equal(all().length, 7);
    const added = db.select().from(productCategories).all().slice(before.length);
    assert.deepEqual(added.map(c => [c.key, c.groupLabel, c.label, c.isBean, c.sampleEligible, c.mixMinQty]), [
      ['tea_200', '테니타', '잎차 200g', 0, 0, 0], ['tea_30', '테니타', '잎차 30g', 0, 0, 6]]);
    assert(all().filter(p => p.category.startsWith('tea_')).every(p => p.available === 1 && p.hidden === 0 && p.costPrice === 0 && JSON.parse(p.detailJson).thumbnailImage.startsWith('/tea/')));
  });
  test('등록한 차의 예전 설명만 새 문구로 바꾸고 직접 고친 설명은 둔다', () => {
    const id = (sku: string) => bySku(sku).productId!;
    const raw = (sku: string) => all().find(p => p.id === id(sku))!.detailJson;
    const set = (sku: string, detailJson: string) => db.update(products).set({ detailJson }).where(eq(products.id, id(sku))).run();
    const first = all().filter(p => p.category.startsWith('tea_')).map(p => [p.id, p.detailJson] as const);
    const cases = [
      ['som-200', '호지차의 고소한 맛과 유자의 산미가 뚜렷합니다.', '호지차의 고소함과 유자의 상큼함, 계피와 생강의 은은한 향'],
      ['mosi-200', '사과와 레몬 껍질 향이 나고 바닐라와 비슷한 단향이 남습니다.', '사과와 레몬제스트 향미 그리고 바닐라의 은은한 단향'],
      ['bidan-200', '난꽃 향이 나고 질감이 부드럽습니다. 감칠맛이 오래 남습니다.', '맑은 흰 꽃향과 부드러운 차향, 오래 남는 감칠맛']];
    for (const [sku, old] of cases) set(sku, JSON.stringify({ description: old, specifications: '그대로' }));
    set('som-30', JSON.stringify({ description: '직접 고친 설명' }));
    createTeaCatalog(sqlite); createTeaCatalog(sqlite);
    for (const [sku, , text] of cases) assert.deepEqual(JSON.parse(raw(sku)), { description: text, specifications: '그대로' });
    assert.equal(JSON.parse(raw('som-30')).description, '직접 고친 설명');
    for (const [pid, detailJson] of first) db.update(products).set({ detailJson }).where(eq(products.id, pid)).run();
  });
  test('등록 뒤 고친 가격은 덮어쓰지 않고, 지운 것만 다시 만든다', () => {
    db.update(products).set({ price: 11000 }).where(eq(products.id, bySku('som-30').productId!)).run();
    db.delete(products).where(eq(products.id, bySku('mosi-200').productId!)).run();
    assert.equal(bySku('mosi-200').state, 'none');
    assert.equal(tea.run('register'), 1);
    assert.equal(bySku('som-30').price, 11000);
    db.update(products).set({ price: 10500 }).where(eq(products.id, bySku('som-30').productId!)).run();
  });
  test('숨기기와 다시 보이기는 차에만 적용된다', () => {
    assert.equal(tea.run('hide'), 6);
    assert(tea.list().items.every(i => i.state === 'hidden'));
    assert.equal(all().find(p => p.id === bean.id)!.hidden, 0);
    tea.run('show');
    assert(tea.list().items.every(i => i.state === 'on'));
  });

  const line = (id: number, qty: number) => { const p = all().find(x => x.id === id)!; return { productId: id, name: p.name, category: p.category, unitPrice: p.price, qty, amount: p.price * qty }; };
  const body = (...items: any[]) => ({ items, note: '', quickRequest: false });
  const preview = (...items: any[]) => confirmCustomerOrder(db, customer.id, body(...items)).quote;
  let serial = 0;
  const place = (...items: any[]) => confirmCustomerOrder(db, customer.id, { ...body(...items), confirmationRevision: preview(...items).revision }, `TEA-${++serial}`).order!;
  const rejected = (pattern: RegExp, fn: () => unknown) => assert.throws(fn, (e: any) => e instanceof OrderConfirmationError && e.status === 400 && pattern.test(e.message));
  const [som, mosi, bidan] = ['som-30', 'mosi-30', 'bidan-30'].map(s => bySku(s).productId!);

  test('30g은 종류를 섞어 6개부터, 200g은 한 봉부터', () => {
    rejected(/테니타 잎차 30g.*6개부터.*현재 5개/, () => preview(line(som, 2), line(mosi, 2), line(bidan, 1)));
    assert.equal(preview(line(som, 2), line(mosi, 2), line(bidan, 2)).supplyAmount, 72000);
    assert.equal(preview(line(bySku('bidan-200').productId!, 1)).totalAmount, 99000);
    rejected(/30g/, () => preview(line(bySku('som-200').productId!, 6), line(som, 1)));
  });
  test('차와 원두의 최소 수량은 서로 채워 주지 않는다', () => {
    rejected(/5kg/, () => preview(line(bean.id, 1), line(som, 6)));
    rejected(/30g/, () => preview(line(bean.id, 5), line(som, 1)));
    assert.equal(preview(line(bean.id, 5)).totalQty, 5);
  });
  test('같은 날 접수한 30g까지 더해 센다', () => {
    const first = place(line(som, 6));
    assert.equal(preview(line(mosi, 1)).totalQty, 7);
    db.update(orders).set({ status: 'done' }).where(eq(orders.id, first.id)).run();
    rejected(/30g/, () => preview(line(mosi, 1)));
  });
  test('분류에서 정한 최소 수량을 바꾸면 바로 따른다', () => {
    db.update(productCategories).set({ mixMinQty: 0 }).where(eq(productCategories.key, 'tea_30')).run();
    assert.equal(preview(line(mosi, 1)).totalQty, 1);
    assert.equal(tea.list().mixMinimum, 0);
    tea.run('register');
    assert.equal(tea.list().mixMinimum, 0, '다시 등록해도 고친 값을 유지');
    db.update(productCategories).set({ mixMinQty: 6 }).where(eq(productCategories.key, 'tea_30')).run();
  });
  test('주문 수정: 줄이면 막고, 원래 모자랐던 주문의 다른 수정은 허용', () => {
    const cats = db.select().from(productCategories).all();
    const q = (qty: number) => [{ category: 'tea_30', qty }];
    assert.equal(newMixShortages(cats, q(5), q(6))[0].need, 1);
    assert.deepEqual(newMixShortages(cats, q(3), q(3)), []);
    assert.deepEqual(newMixShortages(cats, [], q(6)), []);
    assert.deepEqual(mixShortages(undefined, q(1)), []);
  });
  test('가격표에 섞음 조건이 나온다', () => {
    const list = buildOfferList(all(), db.select().from(productCategories).all());
    assert.equal(list.groups.find(g => g.key === 'tea_30')!.mixMinQty, 6);
    assert(offerText(list).includes('종류를 섞어 6개부터 주문'));
    assert(!('mixMinQty' in list.groups.find(g => g.key === 'blend')!));
  });
} finally { sqlite.close(); }
