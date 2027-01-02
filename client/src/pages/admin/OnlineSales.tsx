import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { errMsg, won, wonNum } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { ONLINE_CHANNELS, onlineChannelKeys, type OnlineChannel, type OnlineDay, type OnlineDayState, type OnlineSalesStatus } from "@shared/online-sales";
import "./owner-overview.css";
import "./online-sales.css";

const API = "/api/admin/online-sales";
const day = (ymd: string) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
const weekday = (ymd: string) => "일월화수목금토"[new Date(ymd + "T00:00:00Z").getUTCDay()];
const clock = (h: number, m: number) => `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시${m ? ` ${m}분` : ""}`;
const when = (at: number) => new Date(at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const stateText: Record<OnlineDayState, string> = {
  before: "", unread: "확인 전", none: "매출 없음", waiting: "반영 예정", auto: "자동 반영",
  hand: "직접 적은 금액", older: "예전 판매처 구성으로 반영", linked: "통장 정산에 연결됨", removed: "직접 지움",
};

function DayRow({ d, busy, act }: { d: OnlineDay; busy: boolean; act: (d: OnlineDay, what: "apply" | "keep") => void }) {
  const gap = d.total === null || d.ledger === null ? null : d.total - d.ledger;
  const label = d.state === "before" ? (gap === null ? (d.ledger === null && d.total ? "장부에 없음" : "") : gap === 0 ? "같음" : "다름") : stateText[d.state];
  return <tr data-differs={d.differs || undefined}>
    <th scope="row">{day(d.date)} <small>{weekday(d.date)}</small></th>
    {onlineChannelKeys.map((c) => <td key={c} data-label={ONLINE_CHANNELS[c]}>{d.amounts[c] === null ? "–" : wonNum(d.amounts[c]!)}</td>)}
    <td data-label="판매처 합계"><b>{d.total === null ? "–" : wonNum(d.total)}</b></td>
    <td data-label="장부">{d.ledger === null ? "–" : wonNum(d.ledger)}</td>
    <td data-label="상태"><span>{label}{gap ? ` · ${wonNum(Math.abs(gap))}원 ${gap > 0 ? "적게 적힘" : "많이 적힘"}` : ""}</span>
      {d.differs && <span className="os-acts">
        {d.state !== "linked" && <button type="button" disabled={busy} onClick={() => act(d, "apply")}>판매처 금액으로</button>}
        <button type="button" disabled={busy} onClick={() => act(d, "keep")}>이대로 두기</button></span>}</td>
  </tr>;
}

function Settings({ s, save, saving }: { s: OnlineSalesStatus; save: (v: { enabled: boolean; from: string; channels: OnlineChannel[] }) => void; saving: boolean }) {
  const month = s.today.slice(0, 8) + "01";
  // 이번 달에 직접 적은 매출이 있으면 겹치지 않게 오늘부터, 없으면 1일부터를 먼저 권한다.
  const [from, setFrom] = useState(s.from || (s.days.some((d) => d.date >= month && d.ledger !== null) ? s.today : month));
  const [channels, setChannels] = useState<OnlineChannel[]>(s.channels);
  const written = s.days.filter((d) => d.date >= from && d.ledger !== null && (d.state === "before" || d.state === "hand"));
  const changed = s.enabled && (from !== s.from || channels.join() !== s.channels.join());
  const oldest = s.days[s.days.length - 1]?.date;
  function submit(enabled: boolean) {
    if (enabled && written.length && !confirm(`${day(from)}부터 직접 적은 온라인 매출이 ${written.length}일, ${won(written.reduce((n, d) => n + d.ledger!, 0))} 있습니다.\n이 날들은 그대로 두고 나머지 날에 판매처 매출을 넣습니다.\n\n여러 날 매출을 하루에 모아 적었다면 두 번 더해집니다. 계속할까요?`)) return;
    save({ enabled, from, channels });
  }
  return <section className="ov-block" aria-labelledby="os-set-title">
    <h2 id="os-set-title">{s.enabled ? "자동 반영 켜짐" : "자동 반영 꺼짐"}</h2>
    <p className="ov-quiet">{s.enabled ? `매일 ${clock(s.hour, s.minute)}에 어제까지의 매출을 넣습니다.` : "켜기 전에는 장부를 바꾸지 않습니다. 먼저 아래에서 금액을 비교해 보세요."}</p>
    <form className="os-form" onSubmit={(e) => { e.preventDefault(); submit(true); }}>
      <fieldset><legend>판매처</legend>{onlineChannelKeys.map((c) => <label key={c}>
        <input type="checkbox" checked={channels.includes(c)} onChange={(e) => setChannels(onlineChannelKeys.filter((k) => (k === c ? e.target.checked : channels.includes(k))))} />
        <span>{ONLINE_CHANNELS[c]}{!s.connected[c].ok && <small>연결 필요</small>}</span></label>)}</fieldset>
      <label className="os-from"><span>시작일</span><input type="date" required value={from} min={s.from && oldest && s.from < oldest ? s.from : oldest} onChange={(e) => setFrom(e.target.value)} /></label>
      <div className="os-acts">
        {!s.enabled && <button type="submit" disabled={saving || !channels.length || !!s.running}>켜기</button>}
        {changed && <button type="submit" disabled={saving || !channels.length || !!s.running}>바꾼 내용 저장</button>}
        {s.enabled && <button type="button" disabled={saving || !!s.running} onClick={() => save({ enabled: false, from: s.from, channels: s.channels })}>끄기</button>}
      </div>
    </form>
    {onlineChannelKeys.some((c) => channels.includes(c) && !s.connected[c].ok) && <p className="ov-caution">
      연결되지 않은 판매처가 있으면 반영하지 않습니다. {!s.connected.cafe24.ok && <Link href="/admin/cafe24-orders">온라인몰 연결</Link>} {!s.connected.smartstore.ok && <Link href="/admin/smartstore-orders">스마트스토어 연결</Link>}</p>}
    {s.enabled && channels.join() !== s.channels.join() && <p className="ov-caution">판매처를 바꾸면 이미 넣은 매출은 그대로 두고, 아직 넣지 않은 날부터 새 구성으로 계산합니다.</p>}
    {written.length > 0 && !s.enabled && <p className="ov-caution">{day(from)}부터 직접 적은 온라인 매출이 {written.length}일 있습니다. 여러 날 매출을 하루에 모아 적었다면 시작일을 그 뒤로 정해 주세요.</p>}
  </section>;
}

export default function OnlineSales() {
  const { user } = useAuth();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const q = useQuery<OnlineSalesStatus>({ queryKey: [API], enabled: owner, staleTime: 0, refetchInterval: (x) => (x.state.data?.running ? 2000 : false) });
  const done = () => { qc.invalidateQueries({ queryKey: [API] }); qc.invalidateQueries({ queryKey: ["/api/admin/overview"] }); qc.invalidateQueries({ queryKey: ["/api/admin/store-sales"] }); };
  const check = useMutation({ mutationFn: () => apiRequest("POST", `${API}/check`, {}), onSettled: done });
  const save = useMutation({ mutationFn: (v: object) => apiRequest("PUT", `${API}/settings`, v), onSettled: done });
  const act = useMutation({ mutationFn: ({ d, what }: { d: OnlineDay; what: "apply" | "keep" }) => apiRequest("POST", `${API}/${d.date}/${what}`, { total: d.total, ledger: d.ledger }), onSettled: done });
  function onAct(d: OnlineDay, what: "apply" | "keep") {
    if (what === "apply" && !confirm(`${day(d.date)} 온라인 매출을 ${d.ledger === null ? "없음" : won(d.ledger)}에서 판매처 금액 ${won(d.total!)}으로 바꿀까요?`)) return;
    act.mutate({ d, what });
  }
  const s = q.data, error = save.error ?? act.error ?? check.error;
  const recent = s?.days.slice(0, 30) ?? [], range = s ? (all ? s.days : recent) : [];
  const read = recent.filter((d) => d.total !== null);
  const sum = (pick: (d: OnlineDay) => number | null) => recent.reduce((n, d) => n + (pick(d) ?? 0), 0);
  const other = sum((d) => d.otherPaid), differs = s?.days.filter((d) => d.differs).length ?? 0;
  return <AdminLayout><div className="flow-page erp-page ov-page">
    <div className="erp-page-heading"><div><h1>온라인 매출 반영</h1></div></div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p>
      : q.isError ? <div className="erp-error" role="alert">온라인 매출을 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>
      : !s ? <p className="erp-empty" role="status">불러오는 중…</p> : <>
      <Settings key={`${s.enabled}${s.from}${s.channels}`} s={s} save={(v) => save.mutate(v)} saving={save.isPending} />
      {error && <p className="ov-caution os-error" role="alert">{errMsg(error)}</p>}
      <section className="ov-block" aria-labelledby="os-days-title">
        <div className="ov-head"><h2 id="os-days-title">최근 30일 비교</h2>
          {s.running ? <span className="ov-quiet" role="status">판매처를 읽는 중 · {s.running.done} / {s.running.total}일</span>
            : <button type="button" className="os-check" disabled={check.isPending} onClick={() => check.mutate()}>{s.enabled ? "지금 확인하고 반영" : "판매처 금액 확인"}</button>}</div>
        {!s.running && (s.checkError || (s.enabled && s.lastStatus === "fail")) && <p className="ov-caution" role="alert">{s.checkError || s.lastMessage}</p>}
        {s.enabled && s.lastRunAt > 0 && s.lastStatus === "ok" && !s.running && <p className="ov-quiet">{when(s.lastRunAt)} · {s.lastMessage}</p>}
        {read.length > 0 ? <dl className="os-sums">
          {onlineChannelKeys.map((c) => <div key={c}><dt>{ONLINE_CHANNELS[c]}</dt><dd>{won(sum((d) => d.amounts[c]))}</dd></div>)}
          <div><dt>판매처 합계</dt><dd>{won(sum((d) => d.total))}</dd></div>
          <div><dt>장부의 온라인 매출</dt><dd>{won(sum((d) => d.ledger))}</dd></div>
        </dl> : !s.running && <p className="ov-quiet">아직 읽은 판매처 금액이 없습니다. 확인에는 1분쯤 걸립니다.</p>}
        {differs > 0 && <p className="ov-caution">판매처와 다른 날이 {differs}일 있습니다. 쿠팡처럼 다른 판매처 금액을 함께 적었다면 그대로 두세요.</p>}
        <table className="ov-table os-table">
          <caption className="sr-only">날짜별 판매처 금액과 장부 금액</caption>
          <thead><tr><th scope="col">날짜</th>{onlineChannelKeys.map((c) => <th key={c} scope="col">{ONLINE_CHANNELS[c]}</th>)}<th scope="col">판매처 합계</th><th scope="col">장부</th><th scope="col">상태</th></tr></thead>
          <tbody>{range.map((d) => <DayRow key={d.date} d={d} busy={act.isPending || !!s.running} act={onAct} />)}</tbody>
        </table>
        {s.days.length > 30 && <button type="button" className="os-check" onClick={() => setAll(!all)}>{all ? "최근 30일만 보기" : "더 이전 날짜 보기"}</button>}
        <p className="ov-quiet os-note">결제한 날 기준. 배송비와 부가세를 포함하고, 취소·환불을 뺀 금액입니다. 최근 30일은 확인할 때마다 다시 계산합니다.
          판매 수수료는 빼지 않으므로 <Link href="/admin/money">지출</Link>에 ‘수수료·배송비’로 적어 주세요. 쿠팡 매출은 들어오지 않습니다.
          {other > 0 && ` 예치금이나 네이버포인트로 결제한 ${won(other)}은 온라인몰 금액에서 빠져 있을 수 있습니다.`}</p>
      </section>
    </>}
  </div></AdminLayout>;
}
