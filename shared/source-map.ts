// 니트커피 자료의 위계: 영역 → 주제 → 자료.
// 주제마다 "원본"은 한 곳뿐이다. 나머지는 참고(근거·사본)이거나 보관(지난 판)이다.
// 공개 저장소이므로 여기에는 일반 분류와 화면 주소만 둔다.
// 드라이브 문서처럼 비공개인 링크는 대표 전용 DB 표(owner_sources)에만 저장한다.

export const SOURCE_ROLES = ["origin", "reference", "archive"] as const;
export type SourceRole = (typeof SOURCE_ROLES)[number];
export const SOURCE_ROLE_LABEL: Record<SourceRole, string> = {
  origin: "원본", reference: "참고", archive: "보관",
};

export type SourcePlace = { label: string; href?: string };
export type SourceTopic = {
  id: string;
  title: string;
  terms?: string;      // 검색어
  origin: SourcePlace; // 숫자나 내용이 서로 다르면 이쪽이 맞다
  rule: string;
  also?: SourcePlace[];
};
export type SourceArea = { id: string; title: string; question: string; topics: SourceTopic[] };

export const sourceAreas: SourceArea[] = [
  { id: "money", title: "돈", question: "얼마 벌고, 얼마 남고, 누구에게 받을까", topics: [
    { id: "pnl", title: "매출과 손익", terms: "이익 재무제표 순이익", origin: { label: "재무제표", href: "/admin/financials" },
      rule: "월 손익은 이 숫자만 씁니다. 따로 만든 지출표는 그날의 참고 자료입니다.",
      also: [{ label: "도매 손익", href: "/admin/wholesale-profit" }, { label: "경영 대시보드", href: "/admin/dashboard-pnl" }] },
    { id: "bank", title: "통장 입출금", terms: "은행 계좌 입금", origin: { label: "통장 내역", href: "/admin/bank-review" },
      rule: "은행 거래를 그대로 가져온 기록입니다. 은행 알림 메일은 확인용입니다." },
    { id: "receivable", title: "거래처 미수금", terms: "채권 외상", origin: { label: "채권 관리", href: "/admin/balances" },
      rule: "주문 합계에서 입금 합계를 뺀 금액입니다." },
    { id: "payable", title: "공장에 줄 돈", terms: "채무 미지급 공급처", origin: { label: "공장 채무", href: "/admin/supplier-balances" },
      rule: "발주 합계에서 지급 합계를 뺀 금액입니다." },
    { id: "expense", title: "지출과 고정비", terms: "비용 카드 구독료 임대료", origin: { label: "지출·가계부", href: "/admin/money" },
      rule: "영수증과 카드 명세가 근거이고, 합계는 여기에 적힌 것으로 봅니다.",
      also: [{ label: "매출·비용 자동 반영", href: "/admin/auto-ledger" }, { label: "고정비 항목", href: "/admin/fixed-cost-items" }, { label: "업무 메일 ‘은행·결제’" }] },
    { id: "personal", title: "대표 개인 돈", terms: "가계부 생활비 개인 지출", origin: { label: "개인 가계부", href: "/admin/personal" },
      rule: "사업 손익과 따로 적습니다. 회사에서 가져온 돈은 비용이 아니고, 대표가 대신 낸 돈만 지출에 들어갑니다." },
    { id: "tax", title: "세금계산서와 신고", terms: "부가세 세무사 홈택스", origin: { label: "세금계산서", href: "/admin/tax-invoices" },
      rule: "보낸 계산서는 여기, 받은 계산서와 신고 자료는 메일이 원본입니다.",
      also: [{ label: "업무 메일 ‘세무·회계’" }, { label: "개인 메일 ‘세무·회계’" }] },
  ] },
  { id: "sales", title: "판매", question: "어디에서 무엇이 팔릴까", topics: [
    { id: "store-sales", title: "매장 매출", terms: "포스 POS", origin: { label: "POS 매출 분석", href: "/admin/pos-sales" },
      rule: "상품별 수량은 POS, 손익에 들어가는 매출은 기타매출에 등록한 금액입니다. 매출·비용 자동 반영을 켜면 둘 다 토스포스에서 들어옵니다.",
      also: [{ label: "기타매출", href: "/admin/store-sales" }] },
    { id: "group-order", title: "단체주문", terms: "모임 회사 케이터링 배달", origin: { label: "단체주문 매장 화면", href: "https://order.knitcoffee.co.kr/shop" },
      rule: "주문과 채팅이 따로 저장됩니다. 지금은 체험용이라 실제 주문은 들어오지 않습니다." },
    { id: "wholesale", title: "도매 주문과 거래처", terms: "납품 홀세일", origin: { label: "주문 관리", href: "/admin/orders" },
      rule: "전화나 채팅으로 받은 주문도 여기에 등록해야 매출이 됩니다.",
      also: [{ label: "거래처 관리", href: "/admin/customers" }, { label: "거래처 채팅", href: "/admin/chat" }] },
    { id: "price", title: "가격표와 견적", terms: "오퍼 홀세일 리스트 단가", origin: { label: "오퍼리스트", href: "/admin/offer-list" },
      rule: "보낼 때마다 여기에서 새로 뽑습니다. 드라이브의 PDF는 그때 보낸 판으로만 봅니다.",
      also: [{ label: "견적서", href: "/admin/quotes" }] },
    { id: "online", title: "스마트스토어와 자사몰", terms: "네이버 카페24 온라인", origin: { label: "스마트스토어 주문", href: "/admin/smartstore-orders" },
      rule: "주문은 판매처가 원본입니다. 매출은 온라인 매출 반영을 켜면 매일 저절로 들어옵니다.",
      also: [{ label: "자사몰 주문", href: "/admin/cafe24-orders" }, { label: "온라인 매출 반영", href: "/admin/online-sales" }, { label: "온라인 처리함", href: "/admin/online-inbox" }] },
    { id: "partner", title: "파트너몰", terms: "B2B 임직원", origin: { label: "파트너몰", href: "https://partner.knitcoffee.co.kr" },
      rule: "주문과 회원이 별도로 저장됩니다. 이 관리자 매출에는 자동으로 들어오지 않습니다." },
    { id: "teknita", title: "테니타 온라인몰", terms: "teknita 차 잎차 솜 모시 비단", origin: { label: "테니타 온라인몰", href: "https://teknita.knitcoffee.co.kr" },
      rule: "주문과 상품은 테니타 관리자에 따로 저장됩니다. 이 관리자 매출에는 자동으로 들어오지 않습니다." },
    { id: "coupang", title: "쿠팡", terms: "로켓그로스 입고", origin: { label: "쿠팡 판매자 화면", href: "https://wing.coupang.com" },
      rule: "판매·입고·광고 모두 쿠팡이 원본입니다. 메일은 알림으로만 봅니다." },
  ] },
  { id: "operation", title: "운영", question: "오늘 무엇을 만들고 보내고 채울까", topics: [
    { id: "purchase", title: "발주와 공급처", terms: "매입 공장 원두", origin: { label: "발주 관리", href: "/admin/purchases" },
      rule: "원두 공장 발주는 여기, 매장 비품과 식자재는 발주 기록입니다.",
      also: [{ label: "발주 기록", href: "/admin/staff/supply" }, { label: "업무 메일 ‘주문·발주’" }] },
    { id: "shipping", title: "출고와 송장", terms: "택배 배송", origin: { label: "로스터리 출고", href: "/admin/roastery-shipping/manage" },
      rule: "송장 번호와 출고 상태는 여기만 봅니다." },
    { id: "stock", title: "원두 재고", terms: "실측", origin: { label: "오늘 화면의 원두 재고", href: "/admin" },
      rule: "매장에서 마지막으로 잰 값입니다. 자동으로 줄지 않습니다." },
    { id: "recipe", title: "레시피와 매뉴얼", terms: "제조 지침 오픈 마감", origin: { label: "레시피·매뉴얼", href: "/admin/manuals" },
      rule: "직원에게 보이는 판이 최종본입니다." },
    { id: "quality", title: "추출과 생산 기록", terms: "에스프레소 로그 디저트 폐기", origin: { label: "에스프레소 로그", href: "/admin/espresso" },
      rule: "예전 구글 설문 기록은 보관용입니다. 새 기록은 여기에 남깁니다.",
      also: [{ label: "직원 기록", href: "/admin/staff/logs" }] },
    { id: "calendar", title: "일정", terms: "캘린더 미팅 행사 방문", origin: { label: "운영 캘린더", href: "/admin/operations-calendar" },
      rule: "직원이 알아야 하는 일정은 여기, 대표 미팅과 개인 약속은 구글 캘린더입니다.",
      also: [{ label: "구글 캘린더", href: "https://calendar.google.com" }] },
  ] },
  { id: "people", title: "사람", question: "누가 일하고, 누구를 뽑을까", topics: [
    { id: "schedule", title: "근무표", terms: "시프트 스케줄", origin: { label: "근무 스케줄", href: "/admin/staff/schedule" },
      rule: "개인 캘린더에 적은 근무 시간과 다르면 이 근무표가 맞습니다." },
    { id: "attendance", title: "출퇴근·연차·급여", terms: "근태 휴가 월급", origin: { label: "근태 현황", href: "/admin/staff/attendance" },
      rule: "시급 계산은 출퇴근 기록, 신고된 급여는 세무사 메일이 원본입니다.",
      also: [{ label: "연차 관리", href: "/admin/staff/leave" }, { label: "업무 메일 ‘세무·회계’" }] },
    { id: "hiring", title: "채용", terms: "이력서 지원자 면접", origin: { label: "업무 메일의 채용 라벨" },
      rule: "지원서는 메일 밖으로 옮기지 않습니다. 끝난 채용은 보관 기간을 정해 지웁니다." },
  ] },
  { id: "brand", title: "브랜드", question: "어떻게 보이고, 어떻게 알릴까", topics: [
    { id: "design", title: "디자인 시안과 확정본", terms: "로고 컬러 박스 봉투 유니폼 패키지", origin: { label: "Claude 아티팩트", href: "https://claude.ai/artifacts" },
      rule: "확정한 시안만 원본으로 올리고, 비교하던 시안은 참고로 둡니다." },
    { id: "photo", title: "사진과 영상", terms: "촬영 납품 이미지", origin: { label: "구글 드라이브", href: "https://drive.google.com" },
      rule: "작가가 준 납품 폴더가 원본입니다. 확인용 폴더는 보관입니다." },
    { id: "social", title: "인스타그램과 카카오톡", terms: "SNS 채널 소식 게시물 teknita", origin: { label: "니트커피 인스타그램", href: "https://www.instagram.com/knitcoffee_official/" },
      rule: "게시물은 각 계정이 원본입니다. 카카오톡으로 받은 주문은 주문 관리에 등록합니다.",
      also: [{ label: "테니타 인스타그램", href: "https://www.instagram.com/teknita_official/" }, { label: "카카오톡 채널", href: "https://pf.kakao.com/_xiLQFG" }] },
    { id: "ads", title: "광고", terms: "네이버 구글 쿠팡 광고비 캠페인", origin: { label: "네이버 광고", href: "https://ads.naver.com" },
      rule: "성과와 광고비는 각 광고 화면이 원본이고, 낸 돈은 지출에 적습니다.",
      also: [{ label: "구글 광고", href: "https://ads.google.com" }, { label: "쿠팡 광고", href: "https://advertising.coupang.com" }] },
    { id: "review", title: "리뷰와 방문자", terms: "구글맵 후기 통계", origin: { label: "새 리뷰", href: "/admin/review-alerts" },
      rule: "자사몰 리뷰는 여기, 구글 지도 리뷰는 비즈니스 프로필에서 봅니다.",
      also: [{ label: "사이트 방문 통계", href: "/admin/web-analytics" }, { label: "구글 비즈니스 프로필", href: "https://business.google.com" }] },
  ] },
  { id: "document", title: "문서", question: "무엇을 약속했고, 무엇을 정했을까", topics: [
    { id: "contract", title: "계약과 서명", terms: "계약서 전자서명", origin: { label: "개인 메일 ‘계약·서명’" },
      rule: "서명이 끝난 파일만 원본입니다. 초안은 참고로 둡니다." },
    { id: "plan", title: "기획과 회의", terms: "Ver 2.0 킥오프 컨설팅", origin: { label: "Claude 아티팩트", href: "https://claude.ai/artifacts" },
      rule: "회의에서 정한 결론이 적힌 문서가 원본입니다." },
    { id: "partner-doc", title: "협업과 제안", terms: "팝업 브랜드 공동", origin: { label: "구글 드라이브", href: "https://drive.google.com" },
      rule: "상대가 공유한 폴더가 원본입니다. 받은 사본은 고치지 않습니다.",
      also: [{ label: "업무 메일 ‘견적·협업’" }] },
  ] },
  { id: "system", title: "시스템", question: "프로그램과 계정은 어디서 관리할까", topics: [
    { id: "server", title: "서버와 요금", terms: "Railway 배포 장애", origin: { label: "Railway", href: "https://railway.com/dashboard" },
      rule: "관리자, 파트너몰, 테니타 온라인몰이 돌아가는 곳입니다. 니트커피 온라인몰은 카페24에서 돌아갑니다." },
    { id: "backup", title: "백업", terms: "데이터 복구", origin: { label: "백업", href: "/admin/backup" },
      rule: "이 관리자의 자료는 여기에서 내려받습니다. 파트너몰과 테니타 온라인몰은 따로 저장됩니다." },
    { id: "account", title: "계정과 비밀번호", terms: "로그인 인증", origin: { label: "비밀번호 관리 앱" },
      rule: "비밀번호와 인증 키는 이 화면, 메일, 문서 어디에도 적지 않습니다.",
      also: [{ label: "매니저 권한", href: "/admin/managers" }] },
  ] },
];

export const sourceTopics = sourceAreas.flatMap((area) => area.topics.map((topic) => ({ ...topic, area: area.id })));
export const findTopic = (id: string) => sourceTopics.find((t) => t.id === id);

export type OwnerSource = {
  id: number; topic: string; title: string; place: string; role: SourceRole; url: string; note: string; updatedAt: number;
};
export type OwnerSourceInput = Omit<OwnerSource, "id" | "updatedAt">;

export const SOURCE_LIMIT = { title: 120, place: 60, url: 1000, note: 300, rows: 300 };
export function validSourceUrl(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}

/** 표에서 복사한 목록: 주제 · 이름 · 위치 · 구분 · 주소 · 메모 (탭으로 구분) */
export function parseSourceList(text: string): { rows: OwnerSourceInput[]; errors: string[] } {
  const rows: OwnerSourceInput[] = [], errors: string[] = [];
  const byName = new Map(sourceTopics.flatMap((t) => [[t.title, t.id], [t.id, t.id]] as [string, string][]));
  const roles = new Map(SOURCE_ROLES.flatMap((r) => [[SOURCE_ROLE_LABEL[r], r], [r, r]] as [string, SourceRole][]));
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const [topicName = "", title = "", place = "", roleName = "", url = "", note = ""] = line.split("\t").map((v) => v.trim());
    if (topicName === "주제" && title === "이름") return; // 제목 줄
    const problem = (message: string) => errors.push(`${index + 1}번째 줄: ${message}`);
    const topic = byName.get(topicName), role = roles.get(roleName);
    if (!topic) return problem(`‘${topicName}’ 주제를 찾을 수 없습니다.`);
    if (!title) return problem("이름이 비어 있습니다.");
    if (!role) return problem("구분은 원본·참고·보관 중 하나로 적어 주세요.");
    if (!validSourceUrl(url)) return problem("주소는 https로 시작해야 합니다.");
    if (title.length > SOURCE_LIMIT.title || place.length > SOURCE_LIMIT.place || url.length > SOURCE_LIMIT.url || note.length > SOURCE_LIMIT.note)
      return problem("내용이 너무 깁니다.");
    rows.push({ topic, title, place, role, url, note });
  });
  if (rows.length > SOURCE_LIMIT.rows) errors.push(`한 번에 ${SOURCE_LIMIT.rows}줄까지 넣을 수 있습니다.`);
  return { rows, errors };
}
