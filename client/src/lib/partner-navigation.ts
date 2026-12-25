// Keep the same names and destinations across the header, support pages and mobile menu.
export const partnerLinks = {
  sample: { href: "/sample", label: "샘플 신청", short: "샘플" },
  visit: { href: "/visit-setup", label: "방문 세팅", short: "세팅" },
  chat: { href: "/chat", label: "1:1 문의" },
  board: { href: "/board", label: "게시판" },
  news: { href: "/news", label: "니트커피 소식", short: "소식" },
  help: { href: "/help", label: "도움말" },
  privacy: { href: "/privacy", label: "개인정보 처리방침" },
};

export const supportGroups = [
  { title: "문의와 신청", items: [partnerLinks.chat, partnerLinks.sample, partnerLinks.visit] },
  { title: "소식과 안내", items: [partnerLinks.board, partnerLinks.news, partnerLinks.help, partnerLinks.privacy] },
];

export function isPartnerPage(location: string, href: string) {
  const path = location.split(/[?#]/, 1)[0];
  return path === href || path.startsWith(href + "/");
}
