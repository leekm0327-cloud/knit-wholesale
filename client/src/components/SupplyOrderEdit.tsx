import { useSupplyItemReview } from './SupplyItemInput';
import { draftLine, readLines, SupplyLineEditor, SupplyTotal, type DraftLine } from "./SupplyLines";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { staffFeedback } from "@/lib/staff-feedback";
import { canEditSupply, supplyLabels, type SupplyRecord } from "@shared/supply-workflow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import "./store-tools.css";

const fields = [
  ["orderDate", "발주일", "date"], ["expectedDate", "입고 예정일", "date"],
  ["vendor", "구입처", "text"], ["amount", "금액 (원)", "number"],
  ["destination", "배송지", "text"], ["link", "구매 링크", "url"]
] as const;

export function SupplyOrderEdit({ row, onSaved }: { row: SupplyRecord; onSaved: () => void }) {
  const [form, setForm] = useState<SupplyRecord | null>(null);
  const [rows, setRows] = useState<DraftLine[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const {review,dialog}=useSupplyItemReview(true);
  const editable = canEditSupply(row);
  const stale = form && (!editable || form.updatedAt !== row.updatedAt);
  async function save() {
    if (!form || busy || stale) return;
    if (!form.orderDate || !Number.isInteger(form.amount) || form.amount < 0) {
      setError("발주일과 금액을 확인해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let lines;
      if (rows) {
        try { lines=await review(readLines(rows)); if (!lines) return; }
        catch(e) { setError((e as Error).message); return; }
      }
      await apiRequest("PATCH", `/api/admin/staff/supply-board/${row.id}`, { ...form, lines, version: form.updatedAt });
      setForm(null);
      onSaved();
    } catch (e) {
      setError(staffFeedback(e));
      onSaved();
    } finally { setBusy(false); }
  }
  return <div className="supply-correction">
    <span>{supplyLabels[row.status]}</span>
    {!form && (editable ?
      <Button size="sm" variant="outline" onClick={() => { setForm({ ...row }); setRows(row.lines?.map(draftLine)); setError(""); }} disabled={busy}>발주 수정</Button>
      : <span className="text-sm text-muted-foreground">수정 불가 · {row.receivedAt ? "입고 완료된 기록" : "종료된 기록"}</span>)}
    {form && <fieldset disabled={busy} className="supply-editor">
      <legend>입고 전 발주 수정 · {row.staffName} 작성</legend>
      <div>
        {fields.filter(([key])=>!rows || (key!=="vendor" && key!=="amount")).map(([key, label, type]) => <label key={key}>{label}
          <Input type={type} value={form[key]} min={type === "number" ? 0 : undefined} step={type === "number" ? 1 : undefined}
            onChange={e => setForm({ ...form, [key]: key === "amount" ? Number(e.target.value) : e.target.value })}/>
        </label>)}
      </div>
      {rows ? <><SupplyLineEditor admin rows={rows} onChange={next=>{setRows(next);setError("");}}/><SupplyTotal rows={rows}/></> : <label>품목·수량 <small>{(form.body || "").length.toLocaleString()} / 2,000</small><textarea rows={3} maxLength={2000} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })}/></label>}
      <label>전달사항 <small>{(form.note || "").length.toLocaleString()} / 1,000</small><textarea rows={2} maxLength={1000} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })}/></label>
      {(stale || error) && <p role="alert">{stale ? "발주 기록이 변경됐습니다. 창을 닫고 최신 기록을 확인해 주세요." : error}</p>}
      <div className="flex gap-2"><Button disabled={!!stale} onClick={save}>{busy ? "저장 중…" : "수정 저장"}</Button>
        <Button variant="outline" onClick={() => setForm(null)}>닫기</Button></div>
    </fieldset>}
    {dialog}
  </div>;
}
