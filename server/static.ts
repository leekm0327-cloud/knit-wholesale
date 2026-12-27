import express from 'express';
import type { Express } from 'express';
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { requestSite, siteHtml } from "./sites";

export function serveStatic(app: Express, db: Database.Database) {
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
  app.use(express.static(distPath, {index: false, setHeaders(res, filePath) {
    // 자사몰(knitcoffee.co.kr)이 불러 가는 디자인 파일. 주소 끝의 v 값이 바뀌면 새로 받는다.
    if (filePath.startsWith(path.join(distPath, 'shop') + path.sep)) res.setHeader('Cache-Control', 'public, max-age=3600');
  }}));

  // fall through to index.html if the file doesn't exist
  app.use("/{*path}", page);
}
