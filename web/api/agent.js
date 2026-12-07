import { waitUntil } from "@vercel/functions";
import { db } from "../lib/db.js";
import { requireUser, log } from "../lib/auth.js";
import { work } from "../lib/agent.js";
export const config = { maxDuration: 300, api: { bodyParser: { sizeLimit: "4mb" } } };
const PRIV = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1|metadata)/i;
const now = () => new Date().toISOString();
function clean(h) { const o = {}; for (const [k, v] of Object.entries(h || {})) if (!/^(host|content-length|cookie|origin|referer)$/i.test(k)) o[k] = String(v); return o; }
const fail = (id) => async (e) => { await db.from("jobs").update({ status: "error", error: String(e?.message || e).slice(0, 400), updated_at: now() }).eq("id", id); };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  if (req.method === "POST" && b.resume) { // internal hand-off to a fresh invocation
    const { data } = await db.from("jobs").select("id,status,result").eq("id", String(b.id || "")).maybeSingle();
    const cfg = data?.result?.__cfg;
    if (!data || !cfg || cfg.tok !== b.resume || data.status !== "running") return res.json({ ok: false });
    waitUntil(work(data.id, req.headers.host).catch(fail(data.id)));
    return res.json({ ok: true });
  }
  const a = await requireUser(req, res); if (!a) return; const uid = a.user.id;
  if (req.method === "GET") {
    const { data } = await db.from("jobs").select("status,result,error,updated_at").eq("id", String(req.query.id || "")).eq("user_id", uid).maybeSingle();
    if (!data) return res.json({ status: "missing" });
    const r = { ...(data.result || {}) }; delete r.__cfg; delete r.files;
    if (req.query.lite) delete r.msgs;
    return res.json({ status: data.status, error: data.error, result: r, updated_at: data.updated_at });
  }
  if (req.method !== "POST") return res.status(405).end();
  const id = String(b.id || "").slice(0, 80); if (!id) return res.status(400).json({ error: "agent: id required" });
  if (b.stop) { await db.from("jobs").update({ status: "stopped", updated_at: now() }).eq("id", id).eq("user_id", uid).in("status", ["running", "client"]); return res.json({ ok: true }); }
  let u; try { u = new URL(b.url); } catch { return res.status(400).json({ error: "agent: bad url" }); }
  if (u.protocol !== "https:" || PRIV.test(u.hostname)) return res.status(400).json({ error: "agent: url not allowed" });
  const files = {}; for (const f of Array.isArray(b.files) ? b.files : []) if (f && f.path) files[String(f.path)] = typeof f.content === "string" ? f.content : null;
  const cfg = { tok: Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2),
    url: u.href, headers: clean(b.headers), body: b.body || {}, tools: Array.isArray(b.tools) ? b.tools : [],
    e2b: String(req.headers["x-e2b-key"] || "").trim(), ask: !!b.ask };
  const result = { agent: 1, msgs: Array.isArray(b.messages) ? b.messages : [], steps: [], writes: [], files, content: "", th: "", live: "", liveTh: "", usage: null, sandboxId: String(b.sandboxId || ""), iter: 0, __cfg: cfg };
  const { error: ie } = await db.from("jobs").upsert({ id, user_id: uid, status: "running", result, error: null, updated_at: now() });
  if (ie) return res.status(500).json({ error: "agent: jobs table missing (" + ie.message + ")" });
  await log(uid, "agent");
  waitUntil(work(id, req.headers.host).catch(fail(id)));
  return res.json({ ok: true, id });
}
