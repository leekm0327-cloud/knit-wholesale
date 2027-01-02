import { WHOLESALE_GROUPS, homeOf, type Site } from "@shared/sites";

export const adminModules = [
  {id:"overview",label:"토탈 대시보드"},
  {id:"online",label:"온라인몰 관리"},
  {
    "id": "today",
    "label": "오늘"
  },
  {
    "id": "sales",
    "label": "영업 · 거래처"
  },
  {
    "id": "purchase",
    "label": "구매 · 재고"
  },
  {
    "id": "store",
    "label": "매장 운영"
  },
  {
    "id": "people",
    "label": "직원 · 근무"
  },
  {
    "id": "finance",
    "label": "재무 · 정산"
  },
  {
    "id": "settings",
    "label": "설정 · 연동"
  }
];
export const adminNavigation = [
 {path:"/admin/next",label:"새 본사 화면",owner:true,group:"overview"},
 {path:"/admin/overview",label:"전체 현황",owner:true,group:"overview"},
 {path:"/admin/personal",label:"개인",owner:true,group:"overview"},
 {path:"/admin/company-sites",label:"사이트",owner:true,group:"overview"},
 {path:"/admin/sources",label:"자료 지도",owner:true,group:"overview"},
 {path:"/admin/online-inbox",label:"온라인 처리함",owner:false,group:"online"},
 {path:"/admin/online-sales",label:"온라인 매출 반영",owner:true,group:"online"},
 {path:"/admin/auto-ledger",label:"매출·비용 자동 반영",owner:true,group:"finance"},
 {path:"/admin/wholesale-profit",label:"도매 손익",owner:true,group:"finance"},
 {path:"/admin/cost-sides",label:"매장 비용 옮기기",owner:true,group:"finance"},
 {path:"/admin/dessert-items",label:"디저트 목록",owner:false,group:"store"},
 {path:"/admin/review-alerts",label:"새 리뷰",owner:false,group:"online"},
 {path:"/admin/smartstore-orders",label:"스마트스토어 주문",owner:false,group:"online"},
 {path:"/admin/cafe24-orders",label:"자사몰 주문",owner:false,group:"online"},
 {path:"/admin/shop-care",label:"쇼핑몰 정비",owner:true,group:"online"},
 {path:"/admin/web-analytics",label:"사이트 방문 통계",owner:true,group:"online"},
 {path:"/admin/operations-calendar",label:"운영 캘린더",owner:false,group:"store"},
 {path:"/admin/manuals",label:"레시피·매뉴얼",owner:false,group:"store"},
 {path:"/admin/store-performance",label:"매장 성과 요약",owner:true,group:"store"},
  {
    "path": "/admin/order-summary",
    "label": "도매 주문 요약",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/orders",
    "label": "주문 관리",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/products",
    "label": "상품 관리",
    "owner": false,
    "group": "settings"
  },
  {
    "path": "/admin/tea-catalog",
    "label": "테니타 차 등록",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/product-categories",
    "label": "상품 카테고리",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/customers",
    "label": "거래처 관리",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/customer-activity",
    "label": "미주문 거래처",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/chat",
    "label": "거래처 채팅",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/transactions",
    "label": "거래내역서",
    "owner": false,
    "group": "sales"
  },
 {path:"/admin/offer-list",label:"오퍼리스트",owner:false,group:"sales"},
  {
    "path": "/admin/quotes",
    "label": "견적서",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/tax-invoices",
    "label": "세금계산서",
    "owner": true,
    "group": "finance"
  },
 {path:"/admin/settlement-review",label:"정산 대조",owner:true,group:"finance"},
  {
    "path": "/admin/bank-review",
    "label": "통장 내역",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/balances",
    "label": "채권 관리",
    "owner": false,
    "group": "finance"
  },
  {
    "path": "/admin/suppliers",
    "label": "공급처 관리",
    "owner": false,
    "group": "purchase"
  },
  {
    "path": "/admin/roastery-shipping/manage",
    "label": "로스터리 출고",
    "owner": false,
    "group": "purchase"
  },
  {
    "path": "/admin/purchases",
    "label": "발주 관리",
    "owner": false,
    "group": "purchase"
  },
  {
    "path": "/admin/supplier-payments",
    "label": "공장 지급",
    "owner": false,
    "group": "finance"
  },
  {
    "path": "/admin/supplier-balances",
    "label": "공장 채무",
    "owner": false,
    "group": "finance"
  },
  {
    "path": "/admin/dashboard-pnl",
    "label": "경영 대시보드",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/financials",
    "label": "재무제표",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/store-sales",
    "label": "기타매출",
    "owner": true,
    "group": "store"
  },
  {
    "path": "/admin/pos-sales",
    "label": "POS 매출 분석",
    "owner": true,
    "group": "store"
  },
  {
    "path": "/admin/money",
    "label": "지출·가계부",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/expense-import",
    "label": "지출 불러오기",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/expense-cleanup",
    "label": "지출 재분류",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/expense-duplicates",
    "label": "지출 중복 정리",
    "owner": true,
    "group": "finance"
  },
  {
    "path": "/admin/fixed-cost-items",
    "label": "고정비 항목",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/espresso",
    "label": "에스프레소 로그",
    "owner": false,
    "group": "store"
  },
  {
    "path": "/admin/news",
    "label": "소식",
    "owner": false,
    "group": "store"
  },
  {
    "path": "/admin/popup-notices",
    "label": "팝업 공지",
    "owner": false,
    "group": "store"
  },
  {
    "path": "/admin/board",
    "label": "게시판",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/inquiries",
    "label": "문의",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/visit-setups",
    "label": "방문 세팅",
    "owner": false,
    "group": "sales"
  },
  {
    "path": "/admin/staff",
    "label": "직원 계정",
    "owner": false,
    "group": "people"
  },
  {
    "path": "/admin/staff/attendance",
    "label": "근태 현황",
    "owner": false,
    "group": "people"
  },
  {
    "path": "/admin/staff/schedule",
    "label": "근무 스케줄",
    "owner": false,
    "group": "people"
  },
  {
    "path": "/admin/staff/handover",
    "label": "인수인계·일정",
    "owner": false,
    "group": "store"
  },
  {
    "path": "/admin/staff/supply",
    "label": "발주 기록",
    "owner": false,
    "group": "purchase"
  },
  {
    "path": "/admin/staff/notices",
    "label": "직원 공지",
    "owner": false,
    "group": "people"
  },
  {
    "path": "/admin/staff/leave",
    "label": "연차 관리",
    "owner": false,
    "group": "people"
  },
  {
    "path": "/admin/staff/logs",
    "label": "직원 기록",
    "owner": false,
    "group": "store"
  },
  {
    "path": "/admin/kakao",
    "label": "카카오 알림",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/alimtalk",
    "label": "알림톡",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/managers",
    "label": "매니저",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/activity-logs",
    "label": "활동 로그",
    "owner": false,
    "group": "settings"
  },
  {
    "path": "/admin/automation",
    "label": "자동화",
    "owner": true,
    "group": "settings"
  },
  {
    "path": "/admin/backup",
    "label": "백업",
    "owner": true,
    "group": "settings"
  },
 {path:"/admin/sites",label:"사이트 나누기",owner:true,group:"settings"},
];

/** 그 사이트에서 보여 줄 메뉴. 도매사이트는 도매 일에 맞춰 묶음을 다시 짠다. */
export function navigationFor(site: Site) {
  if (site === "all") return { modules: adminModules, items: adminNavigation };
  if (site === "hq") return { modules: adminModules.filter(m => m.id !== "sales"), items: adminNavigation.filter(i => homeOf(i.path) !== "wholesale") };
  return {
    modules: [{ id: "today", label: "오늘" }, ...WHOLESALE_GROUPS.map(({ id, label }) => ({ id, label }))],
    items: WHOLESALE_GROUPS.flatMap(g => g.paths.map(p => ({ ...adminNavigation.find(i => i.path === "/admin/" + p)!, group: g.id }))),
  };
}
export function activeAdminItem(location: string) {
  return [...adminNavigation].sort((a,b)=>b.path.length-a.path.length).find(i=>location===i.path || location.startsWith(i.path+'/'));
}
export const moduleHref = (id: string) => id === 'today' ? '/admin' : id === 'overview' ? '/admin/overview' : id === 'online' ? '/admin/online-inbox' : '/admin/workspace/'+id;
