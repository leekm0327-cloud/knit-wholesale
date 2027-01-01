import type Database from "better-sqlite3";
import type { SiteTotals } from "../shared/company-sites";
import { getSettings, isAlimtalkConfigured, listTemplates, sendAlimtalk } from "./alimtalk";

/** 솔라피에서 승인받을 템플릿 이름. 승인되면 이 이름으로 찾아 쓰므로 따로 연결하지 않는다. */
export const PARTNER_ORDER_TEMPLATE = "니트커피 파트너몰 새 발주";
type Deps = {
  totals: () => Promise<SiteTotals | null>;
  settings: () => { alertOn: boolean; alertPhone: string };
  templates: typeof listTemplates;
  send: typeof sendAlimtalk;
};

/** 파트너몰의 '확인할 발주'가 늘면 대표(주문 알림 수신번호)에게 알림톡을 보낸다. 거래처 정보는 받지도 보내지도 않는다. */
// shortcut: 건수만 비교해서, 1분 사이에 한 건을 처리하고 한 건이 새로 들어오면 놓친다. 그때도 파트너몰 메일은 간다.
export function createPartnerOrderAlert(db: Database.Database, deps: Deps) {
  db.exec("CREATE TABLE IF NOT EXISTS partner_order_alert(id INTEGER PRIMARY KEY CHECK(id=1), waiting INTEGER NOT NULL)");
  return async () => {
    const totals = await deps.totals();
    if (!totals) return;
    const waiting = totals.tasks.find((t) => t.title === "확인할 발주")!.count;
    const before = db.prepare("SELECT waiting FROM partner_order_alert WHERE id=1").get() as { waiting: number } | undefined;
    if (before?.waiting === waiting) return;
    // 먼저 적어 둔다. 발송 결과를 모를 때 같은 알림을 다시 보내지 않는다.
    db.prepare("INSERT INTO partner_order_alert VALUES(1,?) ON CONFLICT(id) DO UPDATE SET waiting=excluded.waiting").run(waiting);
    if (!before || waiting < before.waiting) return;
    const { alertOn, alertPhone } = deps.settings();
    if (!alertOn) return;
    const template = (await deps.templates()).find((t) => t.name === PARTNER_ORDER_TEMPLATE && (t.status === "APPROVED" || ["APR", "APPROVED"].includes(t.inspectionStatus)));
    if (!template) return;
    for (const phone of Array.from(new Set(alertPhone.split(/[,\s]+/).filter(Boolean))))
      await deps.send({ kind: "파트너몰 발주", customerId: 0, businessName: "", phone, templateId: template.templateId, variables: { 발주건수: String(waiting) } });
  };
}

export function watchPartnerOrders(db: Database.Database, totals: Deps["totals"]) {
  const check = createPartnerOrderAlert(db, { totals, settings: getSettings, templates: listTemplates, send: sendAlimtalk });
  setInterval(() => {
    if (isAlimtalkConfigured()) check().catch((e) => console.error("[partner-order]", e instanceof Error ? e.message : e));
  }, 60000).unref();
}
