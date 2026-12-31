import express from 'express';
import type { Express } from 'express';
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { requestSite, siteHtml } from "./sites";

export function serveStatic(app: Express, db: Database.Database, get: typeof fetch = fetch) {
  const distPath = path.resolve(__dirname, "public");
  // pplx.app 배포 환경에서는 정적 파일이 S3에서 직접 서빙되므로
  // 백엔드 sandbox 내에 dist/public 폴더가 없을 수 있습니다. 그 경우 정적 서빙을 건너뜁니다.
  if (!fs.existsSync(distPath)) {
    // eslint-disable-next-line no-console
    console.log(`[static] no local dist found at ${distPath}, skipping static serve`);
    return;
  }

  // 첫 화면은 주소마다 다르다. 파일을 그대로 보내지 않고 어느 사이트인지 적어 보낸다.
  const index = fs.readFileSync(path.resolve(distPath, "index.html"), "utf8");
  const page = (req: express.Request, res: express.Response) => {
    const site = requestSite(req, db);
    res.setHeader("Cache-Control", "no-store");
    if (site === "hq") res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.type("html").send(siteHtml(index, site));
  };
  app.get("/index.html", page);
  // 인스타그램 프로필에 넣는 링크 모음. link.knitcoffee.co.kr은 첫 화면이 바로 이 페이지다.
  app.get(["/", "/link"], (req, res, next) => {
    if (req.path === "/" && req.hostname !== "link.knitcoffee.co.kr") return next();
    res.sendFile(path.resolve(distPath, "link.html"));
  });
  // 단체주문이 체험용이거나 시험 결제 중이면 카카오톡 문의로 보내고, 실제 주문을 받기 시작하면 저절로 단체주문으로 보낸다.
  app.get("/link/group-order", async (_req, res) => {
    const c: any = await get("https://order.knitcoffee.co.kr/api/config", { signal: AbortSignal.timeout(3000) }).then((r) => r.ok ? r.json() : null).catch(() => null);
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, c?.demo === false && c.pay !== "test" ? "https://order.knitcoffee.co.kr/" : "https://pf.kakao.com/_xiLQFG/chat");
  });
  app.use(express.static(distPath, {index: false, setHeaders(res, filePath) {
    // 자사몰(knitcoffee.co.kr)이 불러 가는 디자인 파일. 카페24에 적힌 주소는 그대로라 화면 파일은 1분마다 새것인지 확인한다.
    // 사진은 바꿀 때마다 새 폴더(v7, v8…)에 넣으므로 오래 두어도 된다.
    const shop = path.join(distPath, 'shop') + path.sep;
    if (filePath.startsWith(shop)) {
      const file = filePath.slice(shop.length);
      res.setHeader('Cache-Control', /^v\d+[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : /^(knit-shop|preview)\./.test(file) ? 'public, max-age=60' : 'public, max-age=3600');
    }
  }}));

  // fall through to index.html if the file doesn't exist
  app.use("/{*path}", page);
}
