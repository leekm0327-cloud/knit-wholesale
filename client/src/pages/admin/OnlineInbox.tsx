import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { OnlineError, OnlineHeading, localTime } from "@/components/orders/OnlineOrderView";
import { useReviewAlert } from "@/hooks/use-review-alert";
import { errMsg } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { INBOX_CHANNELS, INBOX_KINDS, type InboxChannel, type InboxItem, type InboxKind, type InboxSource, type OnlineInbox as Inbox } from "@shared/online-inbox";
import "./online-inbox.css";

const KEY = ["/api/admin/online-inbox"];
const load = async (force = false): Promise<Inbox> => (await apiRequest("GET", KEY[0] + (force ? "?refresh=1" : ""))).json();
const channels = Object.keys(INBOX_CHANNELS) as InboxChannel[], kinds = Object.keys(INBOX_KINDS) as InboxKind[];
type Row = InboxItem & { channel: InboxChannel; late: boolean };

function Item({ row }: { row: Row }) {
  const inside = row.href.startsWith("/");
  const body = <>
    <span className="ib-meta"><b>{INBOX_CHANNELS[row.channel]}</b><span>{row.state}</span>{row.late && <em>늦음</em>}</span>
    <span className="ib-title">{row.title}{row.note && <small>{row.note}</small>}</span>
    <span className="ib-time">{row.at && <span>{localTime(row.at)} 들어옴</span>}{row.due && <span>{localTime(row.due)}까지</span>}</span>
    {inside ? <ChevronRight size={16} aria-label="주문 열기" /> : <ArrowUpRight size={16} aria-label="판매처 새 창" />}
  </>;
  // 주문 화면이 이 번호를 읽어 상세를 바로 연다.
  return <li data-late={row.late || undefined}>{inside
    ? <Link href={row.href} onClick={() => sessionStorage.setItem("knit.openOrder", row.id)}>{body}</Link>
    : <a href={row.href} target="_blank" rel="noopener noreferrer">{body}</a>}</li>;
}

function Channel({ channel, sources }: { channel: InboxChannel; sources: InboxSource[] }) {
  const off = sources.every((s) => s.state === "off");
  return <section><h3>{INBOX_CHANNELS[channel]}</h3>
    {off ? <p>연결 전 · {sources[0].message}</p> : <ul>{sources.map((s) => <li key={s.key} data-alert={s.state === "error"}>
      <span>{INBOX_KINDS[s.kind]}</span>
      <b>{s.readAt ? `${s.items.length}건` : "—"}</b>
      <small>{s.state === "error" ? `읽지 못함 · ${s.message}${s.readAt ? ` · ${localTime(new Date(s.readAt).toISOString())}에 읽은 내용` : ""}` : s.readAt ? `${localTime(new Date(s.readAt).toISOString())} 확인` : "읽는 중"}</small>
    </li>)}</ul>}
  </section>;
}

export default function OnlineInbox() {
  const cache = useQueryClient(), reviews = useReviewAlert();
  const query = useQuery<Inbox>({ queryKey: KEY, queryFn: () => load(), staleTime: 0, retry: false,
    refetchInterval: (q) => q.state.data?.running ? 3000 : 5 * 60000 });
  const data = query.data, sources = data?.sources ?? [];
  const rows = (kind: InboxKind): Row[] => sources.filter((s) => s.kind === kind)
    .flatMap((s) => s.items.map((i) => ({ ...i, channel: s.channel, late: !!i.due && Date.parse(i.due) < data!.now })))
    .sort((a, b) => Number(b.late) - Number(a.late) || (a.due || a.at).localeCompare(b.due || b.at));
  const groups = kinds.map((kind) => ({ kind, rows: rows(kind) }));
  const todo = groups.filter((g) => g.kind !== "stock").flatMap((g) => g.rows), late = todo.filter((r) => r.late).length;
  const failed = sources.some((s) => s.state === "error"), waiting = sources.some((s) => s.state === "wait"), off = channels.filter((c) => sources.some((s) => s.channel === c && s.state === "off"));
  const unread = reviews.data?.state === "ready" && !reviews.isError ? `${reviews.data.unread}건` : reviews.isPending ? "확인 중" : "확인하지 못함";
  return <AdminLayout><div className="erp-page online-page ib-page">
    <OnlineHeading channel="Inbox" title="온라인 처리함" busy={!!data?.running || query.isFetching}
      refresh={() => void load(true).then((d) => cache.setQueryData(KEY, d)).catch(() => void query.refetch())} />
    {query.isPending && <p role="status">판매처에서 읽고 있습니다.</p>}
    {query.isError && <OnlineError message={errMsg(query.error)} retry={() => void query.refetch()} />}
    {data && <>
      <p className="ib-sum" role="status">
        {todo.length ? <>처리할 일 <strong>{todo.length}</strong>건{late > 0 && <em>늦은 일 {late}건</em>}</>
          : waiting ? "판매처에서 읽고 있습니다." : failed ? "읽은 곳에는 처리할 일이 없습니다." : "처리할 일이 없습니다."}
        {data.running && !waiting && <small>새로 읽는 중</small>}
      </p>
      {failed && <p className="on-error">읽지 못한 판매처가 있습니다. 아래 확인 결과를 봐 주세요.</p>}
      {off.length > 0 && <p className="on-note">아직 연결 전이라 이 건수에 없는 판매처: {off.map((c) => INBOX_CHANNELS[c]).join(", ")}</p>}
      {data.notice && <p className="on-error">{data.notice}</p>}
      {groups.filter((g) => g.rows.length).map((g) => <section className="ib-group" key={g.kind} aria-labelledby={"ib-" + g.kind}>
        <h2 id={"ib-" + g.kind}>{INBOX_KINDS[g.kind]} <span>{g.rows.length}</span></h2>
        <ul>{g.rows.map((r) => <Item key={r.channel + r.id} row={r} />)}</ul>
      </section>)}
      <section className="ib-group"><h2>리뷰</h2>
        <p className="on-note">공식몰 새 리뷰 {unread} · <Link href="/admin/review-alerts">리뷰 보기</Link><br />스마트스토어와 쿠팡 리뷰는 본사로 가져올 수 없어 판매처에서 봅니다.</p></section>
      <section className="ib-group"><h2>판매처별 확인 결과</h2>
        <div className="ib-channels">{channels.map((c) => <Channel key={c} channel={c} sources={sources.filter((s) => s.channel === c)} />)}</div>
        <p className="on-note">주문은 최근 30일, 스마트스토어 문의는 90일, 쿠팡 문의와 교환은 28일 안에서 읽습니다. 문의는 들어온 지 하루가 지나면 늦은 일로 봅니다. 쿠팡 재고는 품절이거나 2주 안에 떨어질 상품만 나옵니다.</p>
      </section>
    </>}
  </div></AdminLayout>;
}
