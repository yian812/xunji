import { getStore } from "@netlify/blobs";

const STORE_NAME = "xunji-leaderboard";
const KEY = "all-scores";

export default async (req) => {
  const store = getStore(STORE_NAME);

  // GET：返回所有成绩
  if (req.method === "GET") {
    const rows = (await store.get(KEY, { type: "json" })) || [];
    return new Response(JSON.stringify({ rows }), {
      headers: { "Content-Type": "application/json" }
    });
  }

  // POST：追加一条成绩
  if (req.method === "POST") {
    const newRow = await req.json();
    const existing = (await store.get(KEY, { type: "json" })) || [];
    existing.push(newRow);

    // 按积分降序、同分用时升序，保留前 500 条
    existing.sort((a, b) => b.score - a.score || a.time - b.time);
    const trimmed = existing.slice(0, 500);

    await store.setJSON(KEY, trimmed);

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" }
    });
  }

  return new Response("Method Not Allowed", { status: 405 });
};