import type { Express } from "express";
import type { Product } from "@shared/schema";

// 검색으로 들어온 카페 사장님이 처음 보는 원두 납품 소개. 상품과 가격은 상품 관리의 지금 값을 읽는다.
const URL = "https://wholesale.knitcoffee.co.kr/beans";
const TITLE = "카페 원두 납품 | 무료 샘플 2종, 5kg부터 | 니트커피";
const DESC = "서울 남산 아래 니트커피의 카페 원두 납품. 블렌드와 디카페인 도매가를 바로 확인하고, 최대 2종을 각 500g씩 무료로 맛본 뒤 결정하세요.";
const PAIRING: Record<string, string> = {
  "울 블렌드": "아메리카노, 라떼, 베리에이션",
  "코튼 블렌드": "밸런스 있는 하우스 에스프레소",
  "실크 블렌드": "과일 향이 돋보이는 블랙커피",
};
const PARTNERS = [
  ["depi", "DEPI", "경기도 김포시"],
  ["noz-coffee", "NOZ Coffee", "서울 양재동"], ["bread-residence", "The Bread Residence", "서울 문정동"],
  ["bamboogil", "Bamboogil", "경상남도 산청군"], ["hinter-haus", "Hinter Haus", "경기도 안양시"],
];
const FAQ = [
  ["얼마부터 주문할 수 있나요?", "원두는 5kg부터 발주할 수 있습니다."],
  ["샘플은 어떻게 받나요?", "거래처 가입 후 사업자 승인을 받으면 최대 2종을 각 500g씩 무료로 신청할 수 있습니다. 거래처당 한 번 제공합니다."],
  ["아직 매장을 열기 전인데 문의해도 되나요?", "네. 상호나 사업자번호가 없어도 문의할 수 있습니다. 메뉴와 장비, 바 동선까지 함께 보는 카페 컨설팅도 따로 문의하실 수 있습니다."],
  ["표시된 가격에 부가세가 포함되나요?", "아니요. 이 페이지의 도매가는 모두 부가세 별도입니다."],
];

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 공개해도 되는 값만 고른다. 가격이 0원인 상품은 아직 값을 정하지 않은 것이라 뺀다. */
export function supplyBeans(products: Product[]) {
  return products
    .filter(p => ["blend", "decaf"].includes(p.category) && p.available === 1 && p.hidden !== 1 && p.price > 0)
    .sort((a, b) => a.category.localeCompare(b.category) || a.sortOrder - b.sortOrder || a.id - b.id)
    .map(p => {
      let d: Record<string, unknown> = {};
      try { d = JSON.parse(p.detailJson || "{}") ?? {}; } catch { /* 소개가 없어도 가격은 보인다 */ }
      const kg = Number(/(\d+(?:\.\d+)?)\s*kg/i.exec(p.name)?.[1]) || 0;
      const name = p.name.replace(/\s*\d+(?:\.\d+)?\s*kg.*$/i, "").trim();
      const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
      return { name, kg, price: p.price, notes: text(d.flavorNotes), roast: text(d.roastLevel), pairing: PAIRING[name] ?? "" };
    })
    .filter(b => b.kg > 0);
}

export function renderSupplyPage(products: Product[]): string {
  const beans = supplyBeans(products);
  const faqLd = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
  return `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title><meta name="description" content="${DESC}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Knit Coffee Wholesale">
<meta property="og:title" content="카페 원두, 먼저 맛보고 정하세요"><meta property="og:description" content="${DESC}">
<meta property="og:url" content="${URL}"><meta property="og:image" content="https://wholesale.knitcoffee.co.kr/partners/hinter-haus.jpg">
<link rel="canonical" href="${URL}"><link rel="icon" href="/favicon.png"><meta name="theme-color" content="#f7f5ef">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/beans.css">
<script type="application/ld+json">${faqLd}</script>
</head><body>
<header class="bar wrap"><a href="/"><img src="/knit-logo-horizontal.svg" alt="니트커피 도매" width="112" height="28"></a><a href="/#/login">거래처 로그인</a></header>
<main>
<section class="hero wrap">
  <div><h1>카페 원두,<br>먼저 맛보고 정하세요</h1>
  <p>니트커피는 서울 남산 아래에서 매장을 운영하며 카페에 원두를 보냅니다. 두 가지를 골라 각 500g씩 매장 머신으로 직접 내려보세요.</p>
  <div class="actions"><a class="btn" href="#ask">샘플 상담 받기</a><a class="text" href="#price">도매가 보기</a></div></div>
  <img src="/partners/hinter-haus.jpg" alt="니트커피와 함께한 안양 Hinter Haus의 커피바" width="1200" height="960" fetchpriority="high">
</section>
<section id="price" class="wrap split">
  <div><h2>원두와 도매가</h2><p>부가세 별도이고 5kg부터 발주합니다.</p></div>
  ${beans.length ? `<ul class="beans">${beans.map(b => `<li><div><h3>${esc(b.name)}</h3>${b.notes ? `<p>${esc(b.notes)}</p>` : ""}${b.pairing || b.roast ? `<p class="sub">${esc([b.pairing, b.roast && `${b.roast} 로스팅`].filter(Boolean).join(" · "))}</p>` : ""}</div><strong>${won(b.price)}<small>${b.kg}kg</small></strong></li>`).join("")}</ul>`
    : `<p>지금 가격을 정리하고 있습니다. 아래로 문의하시면 바로 안내해 드립니다.</p>`}
</section>
${beans.length ? `<section class="band"><div class="wrap split">
  <div><h2>한 잔에 원두값은 얼마일까요?</h2><p>쓰시는 양에 맞춰 계산해 보세요.</p></div>
  <div class="calc"><div class="fields">
    <label>원두<select id="c-bean">${beans.map(b => `<option value="${b.price / b.kg}"${b.name === "코튼 블렌드" ? " selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label>
    <label>한 잔에 쓰는 원두 (g)<input id="c-dose" type="number" inputmode="decimal" min="5" max="40" step="0.5" value="18"></label>
    <label>하루 판매 잔 수<input id="c-cups" type="number" inputmode="numeric" min="1" max="2000" value="80"></label></div>
    <output id="c-out" for="c-bean c-dose c-cups"></output>
    <p class="sub">부가세 별도, 한 달 26일 영업 기준입니다. 버리는 샷과 추출 조정에 쓰는 원두는 빠져 있습니다.</p></div>
</div></section>` : ""}
<section class="wrap split"><div><h2>함께한 매장</h2></div>
  <ul class="shops">${PARTNERS.map(([f, n, r]) => `<li><img src="/partners/${f}.jpg" alt="${n} 매장" width="1200" height="960" loading="lazy"><strong>${n}</strong><span>${r}</span></li>`).join("")}</ul></section>
<section class="wrap split"><div><h2>자주 묻는 질문</h2></div>
  <div>${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div></section>
<section id="ask" class="band"><div class="wrap split">
  <div><h2>샘플 상담</h2><p>연락처를 남겨 주시면 매장에 맞는 원두를 함께 고르고 샘플 신청을 도와드립니다.</p><p><a href="https://pf.kakao.com/_xiLQFG/chat" target="_blank" rel="noopener">카카오톡으로 문의</a><br><a href="tel:01084120613">010-8412-0613</a></p></div>
  <form id="ask-form">
    <label>상호<input name="businessName" maxlength="100" autocomplete="organization" placeholder="정해지지 않았으면 비워 두세요"></label>
    <label>연락처 (필수)<input name="phone" type="tel" maxlength="60" autocomplete="tel" required></label>
    <label>지역<input name="region" maxlength="120" placeholder="예: 서울 성수동"></label>
    <label>한 달에 쓰는 원두<select name="volume"><option value="">선택 안 함</option><option>5~10kg</option><option>10~30kg</option><option>30kg 이상</option><option>오픈 준비 중</option></select></label>
    <label class="wide">궁금한 점<textarea name="message" rows="3" maxlength="2000" placeholder="지금 쓰는 원두나 찾는 맛을 적어 주시면 고르기 쉽습니다"></textarea></label>
    <label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
    <p class="sub wide">입력하신 정보는 답변과 상담에만 사용하며 1년 뒤 삭제합니다. <a href="/#/privacy">개인정보 처리방침</a></p>
    <button class="btn wide" type="submit">상담 신청하기</button><p id="ask-result" class="wide" role="status"></p>
  </form></div></section>
</main>
<footer class="wrap"><strong>니트 커피</strong> 대표 이강민 · 사업자등록번호 714-21-01743 · 통신판매업 2024-서울중구-0555<br>서울특별시 중구 소월로2길 30 남산트라팰리스 1층 107호 · <a href="mailto:knitcoffee00@gmail.com">knitcoffee00@gmail.com</a></footer>
<script src="/beans.js" defer></script>
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "ec801d4f33184bd9b4c2b93384fc6417"}'></script>
</body></html>`;
}

export function registerBeanSupplyPage(app: Express, source: { listProducts(): Promise<Product[]> }) {
  app.get("/beans", async (_req, res) => {
    // 상품을 못 읽어도 문의는 받을 수 있어야 한다.
    const products = await source.listProducts().catch(() => [] as Product[]);
    res.setHeader("Cache-Control", "public, max-age=60");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.type("html").send(renderSupplyPage(products));
  });
}
