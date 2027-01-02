// 가상 주문으로 새 본사 화면을 눌러 본다. 먼저 빌드한다. 판매처와 운영 자료에 접속하지 않는다.
// 대표: npx tsx script/preview-order-hub.ts · 매니저: PREVIEW_USER=2 npx tsx script/preview-order-hub.ts
import express from "express";
import { resolve } from "node:path";
const { app } = await import("./tests/order-hub.fixture"), owner = process.env.PREVIEW_USER !== "2";
app.get("/api/auth/me", (_q, r) => r.json({ id: owner ? 1 : 2, role: "admin", adminRole: owner ? "owner" : "manager", managerName: owner ? "미리보기" : "예시 매니저", businessName: "니트커피" }));
app.use("/api", (_q, r) => r.json([]));
app.use(express.static(resolve("dist/public")));
const port = Number(process.env.PORT) || 8774;
app.listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/#/admin/next`));
