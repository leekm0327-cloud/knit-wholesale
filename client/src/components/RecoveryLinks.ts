// Keep recovery independent of the router and the active session.
export function recoveryLinks(path: string) {
  const area = path.split(/[/?]/)[1];
  if (area === "staff") return [
    { href: "/staff", label: "직원 홈으로" },
    { href: "/staff/schedule", label: "근무표" },
    { href: "/staff/handover", label: "인수인계" },
  ];
  if (area === "admin") return [{ href: "/admin", label: "관리자 홈으로" }];
  if (area === "roastery") return [{ href: "/roastery/shipping", label: "출고 관리로" }];
  return [
    { href: "/", label: "처음 화면으로" },
    { href: "/catalog", label: "상품 발주" },
    { href: "/orders", label: "주문 내역" },
    { href: "/help", label: "도움말" },
  ];
}
