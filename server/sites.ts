import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import { HQ_ORIGIN, WHOLESALE_ORIGIN, siteOf, type Site, type SiteStatus } from "../shared/sites";

type DB = Database.Database;

export function initSites(db: DB) {
  db.exec("CREATE TABLE IF NOT EXISTS site_split(id INTEGER PRIMARY KEY CHECK(id=1), split INTEGER NOT NULL, changed_at INTEGER NOT NULL)");
}
export function siteStatus(db: DB): SiteStatus {
  const row = db.prepare("SELECT split,changed_at FROM site_split WHERE id=1").get() as { split: number; changed_at: number } | undefined;
  return { split: row?.split === 1, changedAt: row?.changed_at ?? 0 };
}
export const requestSite = (req: Request, db: DB): Site => siteOf(req.get("host") ?? "", siteStatus(db).split);

/** 우리 관리자 화면에서 보낸 요청인지. 본사 주소도 같은 관리자다. */
export function fromAdmin(req: Request, primary: string): boolean {
  const origin = req.get("Origin");
  return !!origin && (origin === primary || origin === HQ_ORIGIN);
}

/** 첫 화면 HTML에 어느 사이트인지 적는다. 본사는 검색에 나오지 않고 방문 통계에도 섞이지 않게 한다. */
export function siteHtml(html: string, site: Site): string {
  const marked = html.replace("<html ", `<html data-site="${site}" `);
  if (site !== "hq") return marked;
  return marked
    .replace(/<title>[^<]*<\/title>/, '<title>니트커피 본사</title>\n    <meta name="robots" content="noindex, nofollow" />')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, "")
    .replace(/<script[^>]*cloudflareinsights[^>]*><\/script>/, "")
    .replace(/<meta (?:property="og:|name="(?:twitter:|description"))[^>]*>/g, "")
    .replace(/<link rel="canonical"[^>]*>/, "");
}

export function registerSites(app: Express, db: DB, admin: RequestHandler, owner: RequestHandler, log: (req: Request, split: boolean) => Promise<unknown>) {
  initSites(db);
  app.get("/api/admin/site", admin, (_req, res) => res.json(siteStatus(db)));
  app.put("/api/admin/site", owner, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { split } = z.object({ split: z.boolean() }).parse(req.body);
      if (!fromAdmin(req, WHOLESALE_ORIGIN) && req.get("Origin") !== `https://${req.get("host")}`)
        return void res.status(403).json({ message: "관리자 화면에서 바꿔 주세요." });
      // 본사 주소가 실제로 열린다는 증거가 있을 때만 도매사이트에서 메뉴를 뺀다.
      if (split && (req.get("Origin") !== HQ_ORIGIN || requestSite(req, db) !== "hq"))
        return void res.status(409).json({ message: "본사 사이트에 로그인한 뒤 거기에서 나눠 주세요." });
      if (split !== siteStatus(db).split) {
        db.prepare("INSERT INTO site_split VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET split=excluded.split,changed_at=excluded.changed_at").run(split ? 1 : 0, Date.now());
        await log(req, split).catch(() => {});
      }
      res.json(siteStatus(db));
    } catch (e) {
      if (e instanceof z.ZodError) return void res.status(400).json({ message: "나눌지 되돌릴지 골라 주세요." });
      next(e);
    }
  });
}
