import {normalizeTrackingNumber} from './roastery-dispatch';

export type ShippingNoticeState = 'reserved' | 'claimed' | 'accepted' | 'not_accepted' | 'skipped';
export type ShippingNoticeRecord = { state: ShippingNoticeState; updatedAt: number; kind?: 'ready' | 'first_dispatch' };

export function describeShippingNotice(notice: ShippingNoticeRecord, now = Date.now()) {
  if (notice.state === 'skipped') return { text: '알림톡 발송 요청 안 함', detail: '예약 후 발송 조건이 맞지 않아 요청하지 않았어요.', tone: 'neutral' };
  if (notice.state === 'accepted') return { text: '알림톡 발송 요청 접수', detail: '발송 서비스가 요청을 접수했어요. 고객 수신 여부는 확인되지 않았습니다.', tone: 'ok' };
  if (notice.state === 'not_accepted' || now - notice.updatedAt >= 120_000) return { text: '알림톡 결과 확인 필요', detail: '발송 요청의 정상 접수를 확인하지 못했어요. 관리자에게 기존 발송 결과를 확인해 주세요.', tone: 'warning' };
  if (notice.state === 'claimed') return { text: '알림톡 발송 결과 확인 중', detail: '발송 서비스의 접수 결과를 기다리고 있어요.', tone: 'working' };
  return { text: '알림톡 발송 요청 대기', detail: '아직 발송 서비스의 접수를 확인하지 않았어요.', tone: 'working' };
}

export function groupPackingLines(items: ReadonlyArray<{name: string; weight: string; qty: number}>) {
  return Array.from(items.reduce((grouped, item) => {
    const key = JSON.stringify([item.name, item.weight]);
    const previous = grouped.get(key);
    grouped.set(key, previous ? { ...previous, qty: previous.qty + item.qty } : { ...item });
    return grouped;
  }, new Map<string, {name: string; weight: string; qty: number}>()).values());
}

export function readShippingSheetRows(rows: ReadonlyArray<ReadonlyArray<string | number>>, headerIndex: number, columns: {order: number; tracking: number}, carrier: string) {
  if (columns.order < 0 || columns.tracking < 0 || columns.order === columns.tracking) {
    throw Error('주문번호와 송장번호 열을 각각 선택해 주세요.');
  }
  return rows.flatMap((row, index) => {
    if (index <= headerIndex || !row?.some(value => String(value ?? '').trim())) return [];
    const cell = row[columns.tracking];
    return [{
      orderNo: String(row[columns.order] ?? '').trim(),
      tracking: typeof cell === 'number' ? '' : normalizeTrackingNumber(String(cell ?? '')),
      sourceLine: index + 1, carrier, include: true,
      importWarning: typeof cell === 'number' ? '숫자 셀은 앞자리 0이 빠질 수 있습니다. 원본과 대조해 직접 입력하세요.' : undefined,
    }];
  });
}

export function validateShippingDraft(row: {orderNo: string; orderId?: number; tracking: string; importWarning?: string}) {
  if (row.importWarning) return row.importWarning;
  if (!row.orderId && !row.orderNo.trim()) return '주문번호를 입력하거나 주문을 직접 선택하세요.';
  if (!/^[0-9]{8,30}$/.test(row.tracking)) return '송장번호 8~30자리 숫자를 확인해 주세요.';
  return '';
}

export function selectShippingView(value: string | null, isAdmin: boolean) {
  const allowed = isAdmin ? ['missing', 'partial', 'complete', 'review', 'notice', 'all'] : ['missing', 'partial', 'complete'];
  return allowed.includes(value ?? '') ? value! : 'missing';
}


/** Auto-select only unique, familiar headings. Leave ambiguous columns for the operator. */
export function suggestShippingColumns(row: ReadonlyArray<string | number>) {
  const normalize = (value: string | number) => String(value).toLowerCase().replace(/[\s()._-]/g,'');
  const orderLabels = new Set(['주문번호','고객주문번호','원주문번호','orderid','orderno','ordernumber']);
  const trackLabels = new Set(['송장번호','운송장번호','송장','운송장','tracking','trackingno','trackingnumber','waybill']);
  function find(labels: Set<string>) {
    const indexes = row.flatMap((value,i)=>labels.has(normalize(value))?[i]:[]);
    return indexes.length===1?indexes[0]:-1;
  }
  return {order:find(orderLabels),tracking:find(trackLabels)};
}
