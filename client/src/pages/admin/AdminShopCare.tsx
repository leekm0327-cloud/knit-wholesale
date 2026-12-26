import { OnlineHeading, OnlineError } from "@/components/orders/OnlineOrderView";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import type { ShopCare, ShopCareItem, ShopCareKey } from "@shared/cafe24";
import "./shop-care.css";

const KEY = ["/api/admin/cafe24/care"];
const SHOP = "https://knitcoffee.co.kr/";
const DOMAIN = "https://eclogin.cafe24.com/Shop/";
const PERMISSIONS = ["상점 (Store)", "상품 (Product)", "게시판 (Community)"];
const TEXT: Record<ShopCareKey, { title: string; what: string; apply: string }> = {
  design: { title: "새 디자인", what: "상품, 장바구니, FAQ까지 같은 디자인으로 맞춥니다. 메뉴의 Wholesale은 Partner로 연결되고, 비어 있던 교환·반품 주소도 채워집니다.", apply: "모든 손님에게 보이기" },
  price: { title: "잘못된 취소선 가격", what: "할인이 없는데 같은 금액에 취소선이 붙은 상품의 소비자가를 비웁니다. 판매가는 바꾸지 않습니다.", apply: "취소선 없애기" },
  old: { title: "예전 도매 상품", what: "쇼핑몰에 남아 있는 사업자용 상품의 진열을 끕니다. 상품을 지우지는 않습니다.", apply: "진열 끄기" },
  faq: { title: "FAQ 답변", what: "정리해 둔 질문과 답변 10개로 바꿉니다.", apply: "새 답변으로 바꾸기" },
};
const message = (e: unknown) => {
  const raw = e instanceof Error ? e.message.replace(/^\d+:\s*/, "") : "";
  try { return JSON.parse(raw).message || raw; } catch { return raw || "처리하지 못했습니다. 다시 눌러 주세요."; }
};

export default function AdminShopCare() {
  const cache = useQueryClient();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [armed, setArmed] = useState("");
  const query = useQuery<ShopCare>({
    queryKey: KEY, staleTime: 0, retry: false,
    queryFn: async () => (await apiRequest("GET", KEY[0])).json(),
  });
  const oauth = new URLSearchParams(window.location.search).get("cafe24_connection_error");
  const connection = query.data?.connection;
  const items = query.data?.items ?? [];

  async function connect() {
    setBusy("connect"); setError("");
    try {
      const res = await apiRequest("POST", "/api/admin/cafe24/connect", { care: true });
      window.location.assign((await res.json()).url);
    } catch (e) { setError(message(e)); setBusy(""); }
  }
  async function run(key: ShopCareKey, action: "apply" | "undo" | "preview") {
    setArmed(""); setBusy(key); setError("");
    try {
      const next: ShopCareItem = await (await apiRequest("POST", `/api/admin/cafe24/care/${key}`, { action })).json();
      cache.setQueryData<ShopCare>(KEY, old => old && { ...old, items: old.items.map(i => i.key === key ? next : i) });
    } catch (e) { setError(message(e)); void query.refetch(); }
    finally { setBusy(""); }
  }

  return <AdminLayout><div className="erp-page online-page work-list shop-care">
    <OnlineHeading channel="Cafe24" title="쇼핑몰 정비" busy={query.isFetching || !!busy} refresh={() => void query.refetch()} />
    <p className="on-note">knitcoffee.co.kr의 화면과 글을 여기서 바꿉니다. 바꾸기 전 내용을 저장해 두어 되돌릴 수 있습니다.</p>
    {oauth && <OnlineError message={oauth === "invalid_scope"
      ? "카페24 앱에 아래 권한이 아직 없습니다. 개발자센터에서 권한을 추가한 뒤 다시 연결해 주세요."
      : "카페24 연결이 완료되지 않았습니다. 기존 연결은 그대로 유지됩니다."} />}
    {error && <OnlineError message={error} />}
    {query.isPending && <p role="status">쇼핑몰 상태를 확인하고 있습니다.</p>}
    {query.isError && <OnlineError message={message(query.error)} retry={() => void query.refetch()} />}

    {connection && !connection.canCare && <section className="care-card">
      <h2>{connection.state === "not_configured" ? "카페24 앱 등록이 먼저 필요합니다" : "카페24 권한 연결"}</h2>
      {connection.state === "not_configured" ? <p>{connection.message}</p> : <>
        <p>쇼핑몰 설정을 바꾸려면 권한을 한 번 승인해 주셔야 합니다.</p>
        <ol>
          <li>카페24 개발자센터의 앱 권한에서 {PERMISSIONS.join(", ")}을 읽기+쓰기로 바꿔 주세요.</li>
          <li>아래 버튼을 누르고 카페24 화면에서 동의해 주세요.</li>
        </ol>
        <Button disabled={!!busy} onClick={connect}>카페24 권한 연결</Button>
      </>}
    </section>}

    {items.map(item => {
      const text = TEXT[item.key], working = busy === item.key;
      return <section className="care-card" key={item.key} data-state={item.state} data-testid={"care-" + item.key}>
        <header><h2>{text.title}</h2>
          {!item.error && <span>{item.state === "done" ? "완료" : item.state === "preview" ? "미리보기" : "바꾸기 전"}</span>}</header>
        <p>{text.what}</p>
        {item.error ? <OnlineError message={item.error} retry={() => void query.refetch()} />
          : <ul>{item.lines.map(line => <li key={line}>{line}</li>)}</ul>}
        {!item.error && <div className="care-actions">
          {item.key === "design" && item.state === "todo" &&
            <Button disabled={!!busy} onClick={() => run("design", "preview")}>{working ? "처리 중" : "나만 미리보기"}</Button>}
          {item.key === "design" && item.state === "preview" &&
            <Button asChild variant="outline"><a href={SHOP + "?knit=preview"} target="_blank" rel="noopener noreferrer">미리보기 열기</a></Button>}
          {item.state !== "done" && (item.key !== "design" || item.state === "preview") && (armed === item.key
            ? <Button disabled={!!busy} onClick={() => run(item.key, "apply")}>한 번 더 눌러 적용</Button>
            : <Button disabled={!!busy} onClick={() => setArmed(item.key)}>{working ? "처리 중" : text.apply}</Button>)}
          {item.undo && <Button variant="outline" disabled={!!busy} onClick={() => run(item.key, "undo")}>되돌리기</Button>}
        </div>}
      </section>;
    })}

    {connection?.canCare && <section className="care-card">
      <header><h2>대표 주소</h2><span>카페24에서 직접</span></header>
      <p>검색엔진에 knitcoffee00.cafe24.com으로 알려지고 있습니다. 이 설정은 카페24가 외부에서 바꾸는 기능을 열어 두지 않아 관리자에서 직접 눌러 주셔야 합니다.</p>
      <ul><li>카페24 관리자 → 도메인 설정에서 knitcoffee.co.kr을 대표 도메인으로 지정</li></ul>
      <div className="care-actions"><Button asChild variant="outline"><a href={DOMAIN} target="_blank" rel="noopener noreferrer">카페24 관리자 열기</a></Button></div>
    </section>}
  </div></AdminLayout>;
}
