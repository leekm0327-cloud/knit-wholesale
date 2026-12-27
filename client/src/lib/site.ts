import { homeOf, movedOrigin, type Site } from "@shared/sites";

// 서버가 첫 화면 HTML에 적어 준 값. 나누기 전이나 개발 화면에서는 all 이다.
const mark = typeof document === "undefined" ? undefined : document.documentElement.dataset.site;
export const site: Site = mark === "hq" || mark === "wholesale" ? mark : "all";

/** 다른 사이트에 있는 화면이면 그 주소. 필터는 # 앞에 있으므로 같이 옮긴다. */
export function movedTo(path: string, search = window.location.search): string {
  const origin = movedOrigin(site, path);
  return origin && `${origin}/${search}#${path}`;
}

// 다른 사이트에서 넘어왔는데 아직 로그인 전이면, 로그인한 뒤 보려던 화면으로 보낸다.
let opened = typeof window === "undefined" || site === "all" ? "" : window.location.hash.slice(1);
if (!opened.startsWith("/admin/") || opened.startsWith("/admin/login")) opened = "";
export const forgetOpened = () => { opened = ""; };
export function adminHome(owner: boolean): string {
  // 여기서 지우지 않는다. 로그인 중에 두 번 불려도 같은 곳으로 간다. 지우는 일은 AdminLayout이 한다.
  const next = opened && homeOf(opened) !== "both" ? opened : "";
  return next || (site === "hq" && owner ? "/admin/overview" : "/admin");
}
