import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./knit-surfaces.css";

// 직원 사이트 바로가기는 홈에서 시작한다. 개별 업무 링크는 그대로 둔다.
const { pathname, search, hash } = window.location;
const staffEntry = /^\/staff(?:\/(?:home|login))?\/?$/.test(pathname);
const homeHash = /^#\/?staff(?:\/home)?\/?(?:\?.*)?$/.test(hash);
if ((staffEntry && (!hash || hash === "#/")) || (homeHash && hash !== "#/staff")) {
  window.history.replaceState(null, "", `/${search}#/staff`);
} else if (!hash) {
  window.location.hash = "#/";
}

createRoot(document.getElementById("root")!).render(<App />);
