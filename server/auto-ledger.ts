import type { Express, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { z } from "zod";
import type { AutoLedgerStatus } from "../shared/auto-ledger";
import { kstYmdFromTs } from "../shared/orderDate";
import { safeRoute, ymd } from "./auto-job";
import { COST_JOB, costJob, createCostAuto, type CostClients } from "./cost-auto";
import { STORE_JOB, createStoreAuto, storeJob } from "./store-auto";
import { onlineSalesSummary } from "./online-sales";
import type { TossClient } from "./tossplace-client";

export { COST_JOB, STORE_JOB };
let store: ReturnType<typeof createStoreAuto> | null = null, cost: ReturnType<typeof createCostAuto> | null = null;
const ready = <T,>(x: T | null): T => { if (!x) throw new Error("자동 반영이 준비되지 않았습니다."); return x; };
export const runStoreJob = async () => ready(store).run();
export const runCostJob = async () => ready(cost).run();

export function registerAutoLedger(app: Express, db: Database.Database, owner: RequestHandler, clients: CostClients & { toss: TossClient },
  runJob: (key: string) => Promise<unknown>, log: (req: any, action: string, summary: string) => Promise<unknown>, now = () => Date.now()) {
  const s = store = createStoreAuto(db, clients.toss, now), c = cost = createCostAuto(db, clients, now);
  const base = "/api/admin/auto-ledger", actor = (req: any) => z.number().int().positive().parse(req.session.userId);
  const status = (): AutoLedgerStatus => {
    const online = onlineSalesSummary(db, kstYmdFromTs(now()));
    return { store: s.status(), cost: c.status(), online: { enabled: !!online, failed: !!online?.failed, until: online?.until ?? null } };
  };
  const done = async (req: any, res: any, action: string, summary: string) => { await log(req, "auto_ledger." + action, summary); res.json({ message: summary, ...status() }); };
  app.get(base, owner, safeRoute((_req, res) => res.json(status())));
  // 읽는 데 시간이 걸리므로 시작만 하고 돌려준다. 진행은 화면이 다시 물어본다.
  app.post(base + "/store/check", owner, safeRoute((_req, res) => {
    if (!s.busy()) void (storeJob(db).enabled ? runJob(STORE_JOB) : s.run()).catch(() => {});
    res.status(202).json({ ok: true });
  }));
  app.post(base + "/cost/check", owner, safeRoute((_req, res) => {
    if (!c.busy()) void (costJob(db).enabled ? runJob(COST_JOB) : c.run()).catch(() => {});
    res.status(202).json({ ok: true });
  }));
  app.put(base + "/store", owner, safeRoute((req, res) => done(req, res, "settings", s.save(req.body))));
  app.put(base + "/cost", owner, safeRoute((req, res) => done(req, res, "settings", c.save(req.body))));
  app.post(base + "/store/:date/:what", owner, safeRoute((req, res) =>
    done(req, res, "store", s.decide(ymd.parse(req.params.date), z.enum(["apply", "keep"]).parse(req.params.what), req.body))));
  app.post(base + "/cost/actions/:id/undo", owner, safeRoute((req, res) =>
    done(req, res, "undo", c.undo(z.coerce.number().int().positive().parse(req.params.id), actor(req)))));
  app.post(base + "/cost/:source/:id", owner, safeRoute((req, res) =>
    done(req, res, "decide", c.decide(z.enum(["bank", "card"]).parse(req.params.source), z.coerce.number().int().positive().parse(req.params.id), req.body, actor(req)))));
}
