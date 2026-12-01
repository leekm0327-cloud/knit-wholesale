import type Database from "better-sqlite3";
import type { FinancialCashReference, FinancialCashReferenceRow } from "../shared/financial-cash-reference";

const loanCategory = /대출|원리금|원금상환|차입금|이자비용|대출이자|지급이자|^이자$/;

export function financialCashReferenceRange(from: unknown, to: unknown): {from:string;to:string} | null {
  const valid = (v: unknown): v is string => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const time = Date.parse(v);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === v;
  };
  return valid(from) && valid(to) && from <= to ? {from,to} : null;
}

/** Separate source lists, not accounting entries. In particular, the same loan can appear in both bank and business records. */
export function readFinancialCashReference(db: Database.Database, from: string, to: string): FinancialCashReference {
  const personal = db.prepare(`
    SELECT p.id, p.date, COALESCE(c.name, '미분류') AS label, p.memo, p.amount
    FROM personal_ledger p LEFT JOIN personal_categories c ON c.id = p.category_id
    WHERE p.type = 'expense' AND p.date BETWEEN ? AND ?
    ORDER BY p.date DESC, p.id DESC`).all(from, to) as FinancialCashReferenceRow[];

  const bankLoans = db.prepare(`
    SELECT id, substr(at,1,4)||'-'||substr(at,5,2)||'-'||substr(at,7,2) AS date,
      trim(remark) AS label, memo, withdraw AS amount, '원금·이자 미구분' AS treatment
    FROM bank_review
    WHERE environment = 'production' AND state = 'loan' AND currency = 'KRW' AND withdraw > 0
      AND at BETWEEN ? AND ?
    ORDER BY at DESC,id DESC`).all(from.replaceAll("-","")+"000000",to.replaceAll("-","")+"235959") as FinancialCashReferenceRow[];

  const businessLoans = (db.prepare(`
    SELECT e.id,e.expense_date AS date,e.category AS label,e.memo,e.amount,COALESCE(c.cost_type,'sga') AS treatment
    FROM expenses e
    LEFT JOIN fixed_cost_items c ON c.id = (SELECT id FROM fixed_cost_items WHERE name = e.category ORDER BY sort_order DESC,id DESC LIMIT 1)
    WHERE e.expense_date BETWEEN ? AND ?
    ORDER BY e.expense_date DESC,e.id DESC`).all(from,to) as FinancialCashReferenceRow[])
      .filter(r => loanCategory.test(r.label.replace(/\s/g,"")));

  return {from,to,personal,bankLoans,businessLoans};
}
