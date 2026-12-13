import { matchesSearch } from "@/components/AdminListTools";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { staffFeedback } from "@/lib/staff-feedback";
import { FeatureShell, LoadState } from "./FeatureUI";
import type { Manual } from "@shared/workspace-features";

const categories = ["음료 레시피", "디저트 레시피", "오픈·마감", "장비·청소", "응대·기타"];
const normalize = (s: string) => s.toLowerCase().replace(/\s/g, "");

function excerpt(body: string, term: string) {
  const line = body.split("\n").find(line => normalize(line).includes(term));
  if (!line || line.length <= 110) return line;
  const offset = normalize(line).indexOf(term);
  const positions = Array.from(line.matchAll(/\S/g), match => match.index ?? 0);
  const start = Math.max(0, (positions[offset] ?? 0) - 30);
  return (start ? "…" : "") + line.slice(start, start + 110) + (start + 110 < line.length ? "…" : "");
}

export default function Manuals({ staff = false }: { staff?: boolean }) {
  const q = useQuery<Manual[]>({
    queryKey: [staff ? "/api/staff/manuals" : "/api/admin/manuals"], staleTime: 0, refetchInterval: 60000
  });
  const client = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("전체");
  const [scope, setScope] = useState("전체");
  const [selected, setSelected] = useState<number | null>(null);
  const [editor, setEditor] = useState<Partial<Manual> | null>(null);
  const [busy, setBusy] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const editing = !!editor;
  useEffect(() => {
    if (!editing) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [editing]);
  const term = normalize(search);
  const all = (q.data ?? []).filter(m => !staff || m.published);
  const matches = all.filter(m =>
    (category === "전체" || m.category === category) &&
    (staff || scope === "전체" || (scope === "공개" ? m.published : !m.published)) &&
    (normalize(m.title + " " + m.body).includes(term) ||
      (!staff && matchesSearch(search,[m.title,m.category,m.body])))
  );
  function clear() {
    setSearch(""); setCategory("전체"); setScope("전체"); setSelected(null);
  }
  function openEditor(manual: Partial<Manual>) {
    setEditor(manual);
    requestAnimationFrame(() => {
      const input = titleInput.current;
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: "center" });
    });
  }
  const change = (patch: Partial<Manual>) => setEditor(v => ({ ...v, ...patch }));
  async function save() {
    if (staff || !editor || busy) return;
    if (!editor.title?.trim() || !editor.body?.trim()) {
      toast({ variant: "destructive", title: "제목과 내용을 입력해 주세요." });
      return;
    }
    setBusy(true);
    try {
      await apiRequest(editor.id ? "PUT" : "POST", "/api/admin/manuals" + (editor.id ? "/" + editor.id : ""),
        { ...editor, published: !!editor.published });
      setEditor(null);
      void client.invalidateQueries({ queryKey: ["/api/staff/manuals"] });
      await q.refetch();
      toast({ title: editor.published ? "직원에게 공개한 매뉴얼을 저장했습니다." : "비공개 매뉴얼을 저장했습니다." });
    } catch (e) {
      toast({ variant: "destructive", title: staffFeedback(e) });
    } finally { setBusy(false); }
  }

  return <FeatureShell staff={staff} title="레시피 · 업무 매뉴얼">
    <div className="store-view store-manual">
      <LoadState query={q}/>
      {!staff && editor ? <section>
        <div className="workspace-line"><h2>{editor.id ? "매뉴얼 수정" : "새 매뉴얼"}</h2>
          <span>{editor.published ? "직원 공개 예정" : "관리자만 열람"}</span></div>
        <fieldset disabled={busy}>
          <div className="ops-pair">
            <label>제목<input ref={titleInput} maxLength={100} value={editor.title || ""} onChange={e => change({ title: e.target.value })}/></label>
            <label>분류<select value={editor.category} onChange={e => change({ category: e.target.value })}>
              {categories.map(c => <option key={c}>{c}</option>)}
            </select></label>
          </div>
          <label>내용<textarea aria-label="내용" rows={9} maxLength={20000} value={editor.body || ""}
            onChange={e => change({ body: e.target.value })} placeholder={"재료·용량\n제조 순서\n주의사항"}/></label>
          <label className="ops-check"><input type="checkbox" checked={!!editor.published}
            onChange={e => change({ published: +e.target.checked })}/>직원에게 공개</label>
          <p className="f-muted">공개를 해제하고 저장하면 직원 목록에서 사라집니다.</p>
          <div className="ops-buttons">
            <button className="f-primary" onClick={save}>{busy ? "저장 중…" : "저장"}</button>
            <button onClick={() => { if (confirm("작성 중인 내용을 닫을까요?")) setEditor(null); }}>취소</button>
          </div>
        </fieldset>
      </section> : <section>
        <div className="ops-search-row">
          <input type="search" aria-label="매뉴얼 검색" value={search} onChange={e => setSearch(e.target.value)} placeholder={staff ? "제목·재료·작업명 검색" : "분류·제목·재료·작업명 검색"}/>
          <select aria-label="매뉴얼 분류" value={category} onChange={e => setCategory(e.target.value)}>
            {["전체", ...categories].map(c => <option key={c} value={c}>{c === "전체" ? "전체 분류" : c}</option>)}
          </select>
          {!staff && <button className="f-primary" onClick={() => openEditor({ title: "", body: "", category: categories[0], published: 0 })}>새 매뉴얼 작성</button>}
        </div>
        <div className="workspace-line">
          <h2>매뉴얼 {!q.isPending && !q.isError && <small aria-live="polite">{matches.length}개</small>}</h2>
          {(search || category !== "전체" || scope !== "전체") && <button className="workspace-link" onClick={clear}>검색 초기화</button>}
          {!staff && <div className="ops-filters" role="group" aria-label="공개 범위">
            {["전체", "공개", "비공개"].map(label =>
              <button key={label} aria-pressed={scope === label} onClick={() => setScope(label)}>{label}</button>)}
          </div>}
        </div>
        {!q.isPending && !q.isError && !matches.length && <p className="ops-empty-row" role="status">
          {all.length ? "조건에 맞는 매뉴얼이 없습니다." : staff ? "공개된 매뉴얼이 없습니다." : "등록된 매뉴얼이 없습니다."}
        </p>}
        {!q.isError && matches.map(m => {
          const open = selected === m.id;
          const hit = term && !normalize(m.title).includes(term) && !open
            ? excerpt(m.body, term) || (!staff && search.trim().split(/\s+/).map(word=>excerpt(m.body,normalize(word))).find(Boolean)) : "";
          return <article key={m.id} className="ops-manual">
            <button aria-expanded={open} onClick={() => setSelected(open ? null : m.id)}>
              <strong>{m.title}</strong>
              <span>{m.category} · {!staff && (m.published ? "공개 · " : "비공개 · ")}수정 {new Date(m.updatedAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}</span>
              {hit && <small>{hit}</small>}
            </button>
            {open && <>
              <div className="f-doc">{m.body}</div>
              <div className="ops-buttons">
                {!staff && <button className="f-primary" onClick={() => openEditor({ ...m })}>수정 · 공개 설정</button>}
                <button onClick={e => {
                  e.currentTarget.closest("article")?.querySelector("button")?.focus();
                  setSelected(null);
                }}>본문 닫기</button>
              </div>
            </>}
          </article>;
        })}
      </section>}
    </div>
  </FeatureShell>;
}
export function StaffManuals() { return <Manuals staff/>; }
