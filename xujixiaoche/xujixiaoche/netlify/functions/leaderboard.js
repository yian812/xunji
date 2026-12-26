import { getStore } from '@netlify/blobs';

// 全班共享排行榜：用 Netlify Blobs 存一份 JSON 数组，站点级持久化，所有访问者读写同一份
const STORE = 'xunji_leaderboard';
const KEY = 'entries';
const MAX_ROWS = 500; // 最多保留 500 条，防止无限增长

const CORS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store'
};
const ok = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: CORS });

export default async (req) => {
  const store = getStore(STORE);
  try {
    // GET：返回当前榜单
    if (req.method === 'GET' || req.method === 'HEAD') {
      const rows = await store.get(KEY, { type: 'json' }) || [];
      return ok({ rows: Array.isArray(rows) ? rows : [] });
    }

    // POST：追加一条成绩（带乐观锁重试，避免多人同时提交时互相覆盖）
    if (req.method === 'POST') {
      let row;
      try { row = await req.json(); } catch { return ok({ error: '无效的请求体' }, 400); }
      if (!row || typeof row.name !== 'string') return ok({ error: '缺少必要字段' }, 400);
      const clean = {
        name: String(row.name).slice(0, 12),
        score: Math.max(0, Math.min(100000, Number(row.score) || 0)),
        coins: Math.max(0, Math.min(1000, Number(row.coins) || 0)),
        time: Math.max(0, Math.min(120, Number(row.time) || 0)),
        hits: Math.max(0, Math.min(10000, Number(row.hits) || 0)),
        levelKey: String(row.levelKey || '其他').slice(0, 60),
        level: String(row.level || row.levelKey || '其他').slice(0, 60),
        date: Number(row.date) || Date.now()
      };
      for (let i = 0; i < 6; i++) {
        const entry = await store.getWithMetadata(KEY, { type: 'json' });
        const rows = Array.isArray(entry?.data) ? entry.data.slice() : [];
        // 按「昵称 + 地图」去重，只保留最高分（同分用时短者优先）
        const idx = rows.findIndex(r => r.name === clean.name && (r.levelKey || r.level) === clean.levelKey);
        let result;
        if (idx < 0) { rows.push(clean); result = 'new'; }
        else {
          const old = rows[idx];
          const better = clean.score > old.score || (clean.score === old.score && clean.time < old.time);
          if (better) { rows[idx] = clean; result = 'improved'; }
          else return ok({ ok: true, result: 'kept' }); // 未超过最高分，无需写入
        }
        rows.sort((a, b) => b.score - a.score || a.time - b.time);
        const trimmed = rows.slice(0, MAX_ROWS);
        try {
          const res = await store.setJSON(KEY, trimmed, entry?.etag ? { onlyIfMatch: entry.etag } : {});
          if (res?.modified !== false) return ok({ ok: true, result });
        } catch (conflict) { /* ETag 冲突，重试 */ }
      }
      return ok({ error: '提交繁忙，请重试' }, 503);
    }

    return ok({ error: '不支持的请求方式' }, 405);
  } catch (e) {
    return ok({ error: '服务器错误：' + (e?.message || e) }, 500);
  }
};
