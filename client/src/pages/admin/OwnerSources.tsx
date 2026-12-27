import { useState } from "react";
import { Link, useRoute } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { matchesSearch } from "@/components/AdminListTools";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { errMsg } from "@/lib/format";
import {
  parseSourceList, sourceAreas, SOURCE_LIMIT, SOURCE_ROLES, SOURCE_ROLE_LABEL,
  type OwnerSource, type OwnerSourceInput, type SourcePlace, type SourceRole, type SourceTopic,
} from "@shared/source-map";
import "./owner-overview.css";

function Place({ place }: { place: SourcePlace }) {
  if (!place.href) return <span>{place.label}</span>;
  return place.href.startsWith("/") ? <Link href={place.href}>{place.label} →</Link>
    : <a href={place.href} target="_blank" rel="noopener noreferrer">{place.label} ↗</a>;
}

function Item({ item, edit }: { item: OwnerSource; edit: (item: OwnerSource) => void }) {
  return <li>
    <small>{SOURCE_ROLE_LABEL[item.role]}</small>
    <div>
      {item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title} ↗</a> : <span>{item.title}</span>}
      {(item.place || item.note) && <p>{[item.place, item.note].filter(Boolean).join(" · ")}</p>}
    </div>
    <button type="button" onClick={() => edit(item)} aria-label={`${item.title} 고치기`}>고치기</button>
  </li>;
}

function Topic({ topic, items, edit, add }: { topic: SourceTopic; items: OwnerSource[]; edit: (item: OwnerSource) => void; add: () => void }) {
  const live = items.filter((i) => i.role !== "archive"), old = items.filter((i) => i.role === "archive");
  return <article className="src-topic">
    <h3>{topic.title}</h3>
    <div>
      <p className="src-origin"><small>원본 위치</small><Place place={topic.origin} /></p>
      <p className="src-rule">{topic.rule}</p>
      {topic.also && <p className="ov-rest"><span>함께 보기</span>{topic.also.map((p) => <Place key={p.label} place={p} />)}</p>}
      {live.length > 0 && <ul className="src-items">{live.map((i) => <Item key={i.id} item={i} edit={edit} />)}</ul>}
      {old.length > 0 && <details className="src-old"><summary>보관 {old.length}개</summary>
        <ul className="src-items">{old.map((i) => <Item key={i.id} item={i} edit={edit} />)}</ul></details>}
      <button type="button" className="src-add" onClick={add} aria-label={`${topic.title}에 자료 추가`}>자료 추가</button>
    </div>
  </article>;
}

type Draft = OwnerSourceInput & { id?: number };
export default function OwnerSources() {
  const { user } = useAuth();
  const owner = user?.role === "admin" && (user as any)?.adminRole === "owner";
  const [, params] = useRoute("/admin/sources/:area?");
  const area = sourceAreas.find((a) => a.id === params?.area);
  const q = useQuery<OwnerSource[]>({ queryKey: ["/api/admin/sources"], enabled: owner, staleTime: 0 });
  const client = useQueryClient();
  const { toast } = useToast();
  const [term, setTerm] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState("");
  const parsed = parseSourceList(list);
  const items = q.isError ? [] : q.data ?? [];
  const open = (next: Draft) => { setConfirming(false); setDraft(next); };
  const set = (patch: Partial<Draft>) => setDraft((d) => d && { ...d, ...patch });

  async function run(work: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    try {
      const title = await work();
      await client.invalidateQueries({ queryKey: ["/api/admin/sources"] });
      toast({ title });
    } catch (e) { toast({ variant: "destructive", title: errMsg(e) }); }
    finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const { id, topic, title, place, role, url, note } = draft!;
    await apiRequest(id ? "PUT" : "POST", id ? `/api/admin/sources/${id}` : "/api/admin/sources", { topic, title, place, role, url, note });
    setDraft(null);
    return "자료 위치를 저장했습니다.";
  });
  const remove = () => run(async () => {
    await apiRequest("DELETE", `/api/admin/sources/${draft!.id}`);
    setDraft(null);
    return "목록에서 지웠습니다. 원본 파일은 그대로 있습니다.";
  });
  const load = () => run(async () => {
    const r = await (await apiRequest("POST", "/api/admin/sources/import", { text: list })).json();
    setList("");
    return `새 자료 ${r.added}개, 고친 자료 ${r.updated}개`;
  });

  // 검색은 영역을 가리지 않고 전체에서 찾는다.
  const shown = sourceAreas.filter((a) => term.trim() || !area || a.id === area.id).map((a) => ({
    ...a, topics: a.topics.flatMap((t) => {
      const mine = items.filter((i) => i.topic === t.id);
      if (!term.trim()) return [{ topic: t, mine }];
      if (matchesSearch(term, [a.title, t.title, t.terms, t.origin.label, ...(t.also ?? []).map((p) => p.label)])) return [{ topic: t, mine }];
      const hit = mine.filter((i) => matchesSearch(term, [t.title, i.title, i.place, i.note]));
      return hit.length ? [{ topic: t, mine: hit }] : [];
    }),
  })).filter((a) => a.topics.length);

  return <AdminLayout><div className="flow-page erp-page ov-page">
    <div className="erp-page-heading"><div><h1>자료 지도</h1><p>주제마다 원본을 두는 곳은 하나입니다. 내용이 서로 다르면 원본을 따릅니다.</p></div></div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p> : <>
      <div className="src-tools">
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="자료 찾기" placeholder="세금계산서, 촬영 사진, 가격표" />
        <nav aria-label="자료 영역">
          <Link href="/admin/sources" aria-current={!area ? "page" : undefined}>전체</Link>
          {sourceAreas.map((a) => <Link key={a.id} href={`/admin/sources/${a.id}`} aria-current={area?.id === a.id ? "page" : undefined}>{a.title}</Link>)}
        </nav>
      </div>
      {q.isError && <div className="erp-error" role="alert">등록한 자료를 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>}
      {shown.map((a) => <section key={a.id} className="ov-block src-area" aria-labelledby={`src-${a.id}`}>
        <div className="src-area-head"><h2 id={`src-${a.id}`}>{a.title}</h2><p className="ov-quiet">{a.question}</p></div>
        {a.topics.map(({ topic, mine }) => <Topic key={topic.id} topic={topic} items={mine} edit={open}
          add={() => open({ topic: topic.id, title: "", place: "", role: "reference", url: "", note: "" })} />)}
      </section>)}
      {!shown.length && <p className="erp-empty" role="status">맞는 자료가 없습니다.</p>}
      <details className="ov-block src-import">
        <summary>목록으로 한꺼번에 넣기</summary>
        <p className="ov-quiet">파일을 고르거나 표를 그대로 붙여 넣으세요. 주제, 이름, 위치, 구분, 주소, 메모 순서입니다. 같은 주소는 새로 만들지 않고 고칩니다.</p>
        <input type="file" accept=".tsv,.txt" aria-label="목록 파일" onChange={async (e) => {
          const input = e.currentTarget, file = input.files?.[0];
          if (file) setList(await file.text());
          input.value = "";
        }} />
        <textarea value={list} onChange={(e) => setList(e.target.value)} rows={6} aria-label="자료 목록" />
        {list.trim() && <p role="status" className={parsed.errors.length ? "ov-caution" : "ov-quiet"}>
          {parsed.errors.length ? parsed.errors.slice(0, 3).join(" ") : `${parsed.rows.length}개를 넣을 수 있습니다.`}</p>}
        <button type="button" disabled={busy || !parsed.rows.length || parsed.errors.length > 0} onClick={load}>{busy ? "넣는 중…" : "목록 넣기"}</button>
      </details>
    </>}
    <Dialog open={!!draft} onOpenChange={(next) => { if (!next) setDraft(null); }}>
      <DialogContent className="erp-admin src-dialog" aria-describedby={undefined}>
        <DialogTitle>{draft?.id ? "자료 고치기" : "자료 추가"}</DialogTitle>
        {draft && <form onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label>이름<input required maxLength={SOURCE_LIMIT.title} value={draft.title} onChange={(e) => set({ title: e.target.value })} /></label>
          <label>주소<input type="url" maxLength={SOURCE_LIMIT.url} value={draft.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} /></label>
          <label>주제<select value={draft.topic} onChange={(e) => set({ topic: e.target.value })}>
            {sourceAreas.map((a) => <optgroup key={a.id} label={a.title}>{a.topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
          </select></label>
          <label>구분<select value={draft.role} onChange={(e) => set({ role: e.target.value as SourceRole })}>
            {SOURCE_ROLES.map((r) => <option key={r} value={r}>{SOURCE_ROLE_LABEL[r]}</option>)}
          </select></label>
          <label>위치<input maxLength={SOURCE_LIMIT.place} value={draft.place} placeholder="드라이브, 업무 메일" onChange={(e) => set({ place: e.target.value })} /></label>
          <label>메모<input maxLength={SOURCE_LIMIT.note} value={draft.note} onChange={(e) => set({ note: e.target.value })} /></label>
          <p className="ov-quiet">비밀번호나 인증 키는 적지 마세요.</p>
          <div className="src-actions">
            <button type="submit" disabled={busy}>{busy ? "저장 중…" : "저장"}</button>
            {draft.id && <button type="button" disabled={busy} data-loss={confirming || undefined} onClick={() => confirming ? remove() : setConfirming(true)}>
              {confirming ? "한 번 더 누르면 목록에서 지웁니다" : "목록에서 지우기"}</button>}
          </div>
        </form>}
      </DialogContent>
    </Dialog>
  </div></AdminLayout>;
}
