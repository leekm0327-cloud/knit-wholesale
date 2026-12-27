import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { useAuth } from "@/lib/auth";
import { navigationFor } from "@/lib/admin-navigation";
import { errMsg } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { site } from "@/lib/site";
import { HQ_ORIGIN, WHOLESALE_ORIGIN, type Site, type SiteStatus } from "@shared/sites";
import "./owner-overview.css";
import "./admin-sites.css";

const host = (origin: string) => new URL(origin).host;

function Side({ of, name, origin, note }: { of: Site; name: string; origin: string; note: string }) {
  const { modules, items } = navigationFor(of);
  return <section aria-labelledby={`site-${of}`}>
    <h2 id={`site-${of}`}>{name}{site === of && <small>지금 보는 곳</small>}</h2>
    <p className="ov-quiet"><a href={origin + "/#/admin"}>{host(origin)}</a> · {note}</p>
    <dl>{modules.map((m) => {
      const mine = items.filter((i) => i.group === m.id);
      return <div key={m.id}><dt>{m.label}</dt><dd>{m.id === "today" ? (of === "hq" ? "할 일, 발주, 재고, 근무" : "주문, 출고, 새 문의, 주문이 늦은 거래처") : mine.map((i) => i.label).join(", ")}</dd></div>;
    })}</dl>
  </section>;
}

export default function AdminSites() {
  const { user } = useAuth(), client = useQueryClient();
  const owner = (user as any)?.adminRole === "owner";
  const q = useQuery<SiteStatus>({ queryKey: ["/api/admin/site"], enabled: owner });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const split = q.data?.split;

  async function change(next: boolean) {
    if (!confirm(next ? "도매사이트에서 본사 메뉴를 뺄까요? 언제든 되돌릴 수 있습니다." : "도매사이트에 모든 메뉴를 다시 보일까요?")) return;
    setBusy(true); setError("");
    try {
      await apiRequest("PUT", "/api/admin/site", { split: next });
      // 어느 사이트인지는 첫 화면 HTML에 적혀 있어 새로 받아야 한다.
      if (site === "hq") await client.invalidateQueries({ queryKey: ["/api/admin/site"] });
      else window.location.reload();
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(false); }
  }

  return <AdminLayout><div className="flow-page erp-page ov-page">
    <div className="erp-page-heading"><div><h1>사이트 나누기</h1><p>주문과 장부는 하나이고, 보는 화면만 나뉩니다.</p></div></div>
    {user && !owner ? <p className="ov-quiet">대표 계정에서 볼 수 있습니다.</p> : <>
      {q.isError && <div className="erp-error" role="alert">상태를 불러오지 못했습니다.<button onClick={() => q.refetch()}>다시 시도</button></div>}
      {q.data && <section className="ov-block site-state" aria-labelledby="site-state-title">
        <h2 id="site-state-title">{split ? "나뉘어 있음" : "아직 한 사이트"}</h2>
        {split ? <p className="ov-quiet">도매사이트에는 도매 메뉴만 보입니다. 옮긴 화면의 예전 즐겨찾기와 알림 링크는 본사로 이어집니다.</p>
          : site === "hq" ? <p className="ov-quiet">본사 주소가 잘 열렸습니다. 나누면 도매사이트에서 본사 메뉴가 빠집니다.</p>
          : <><p className="ov-quiet">본사 주소를 연결하기 전에는 메뉴를 빼지 않습니다. 연결한 뒤 본사 사이트에서 나눕니다.</p>
            <ol>
              <li>Railway의 도매 서비스 → Settings → Networking에서 <b>{host(HQ_ORIGIN)}</b>을 추가합니다.</li>
              <li>화면에 나온 CNAME과 TXT를 카페24 도메인 관리의 DNS 설정에 그대로 넣습니다.</li>
              <li>30분쯤 뒤 <a href={HQ_ORIGIN + "/#/admin/sites"} target="_blank" rel="noopener noreferrer">본사 사이트 ↗</a>에 로그인해 ‘나누기’를 누릅니다.</li>
            </ol></>}
        {(split || site === "hq") && <button type="button" disabled={busy} onClick={() => change(!split)}>{split ? "한 사이트로 되돌리기" : "나누기"} →</button>}
        {error && <p className="ov-caution" role="alert">{error}</p>}
      </section>}
      <div className="site-sides">
        <Side of="hq" name="본사" origin={HQ_ORIGIN} note="회사 전체를 봅니다" />
        <Side of="wholesale" name="도매" origin={WHOLESALE_ORIGIN} note="거래처가 주문하는 주소는 그대로입니다" />
      </div>
    </>}
  </div></AdminLayout>;
}
