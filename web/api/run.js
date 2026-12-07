import { db } from "../lib/db.js";
import { requireUser } from "../lib/auth.js";
export const config = { maxDuration: 300, api: { bodyParser: { sizeLimit: "4mb" } } };
const PRIV = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1|metadata)/i;
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const a = await requireUser(req, res); if (!a) return; const uid = a.user.id;
  if (req.method === "GET") {
    const { data } = await db.from("jobs").select("status,result,error,updated_at").eq("id", String(req.query.id || "")).eq("user_id", uid).maybeSingle();
    return res.json(data || { status: "missing" });
  }
  if (req.method !== "POST") return res.status(405).end();
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  const id = String(b?.id || "").slice(0, 80); if (!id) return res.status(400).json({ error: "id required" });
  if (b.stop) { await db.from("jobs").update({ status: "stopped" }).eq("id", id).eq("user_id", uid).eq("status", "running"); return res.json({ ok: true }); }
  let u; try { u = new URL(b.url); } catch { return res.status(400).json({ error: "relay: bad url" }); }
  if (u.protocol !== "https:" || PRIV.test(u.hostname)) return res.status(400).json({ error: "relay: url not allowed" });
  const save = (o) => db.from("jobs").update({ ...o, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", uid);
  const { error: ie } = await db.from("jobs").upsert({ id, user_id: uid, status: "running", result: null, error: null, updated_at: new Date().toISOString() });
  if (ie) return res.status(500).json({ error: "relay: jobs table missing (" + ie.message + ")" });
  const h = {}; for (const [k, v] of Object.entries(b.headers || {})) if (!/^(host|content-length|cookie|origin|referer)$/i.test(k)) h[k] = String(v);
  const ac = new AbortController(); let up;
  try { up = await fetch(u.href, { method: "POST", headers: h, body: typeof b.body === "string" ? b.body : JSON.stringify(b.body || {}), signal: ac.signal }); }
  catch (e) { await save({ status: "error", error: String(e.message || e).slice(0, 300) }); return res.status(502).json({ error: { message: String(e.message || e) } }); }
  const ct = up.headers.get("content-type") || "";
  if (!up.ok || ct.indexOf("event-stream") < 0 || !up.body) {
    const t = await up.text(); let j = null; try { j = JSON.parse(t); } catch {}
    await save(up.ok && j ? { status: "done", result: j } : { status: "error", error: ("Provider returned " + up.status + " " + t).slice(0, 400) });
    res.status(up.status).setHeader("content-type", ct || "application/json"); return res.end(t);
  }
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" });
  let gone = false; const w = (s) => { if (gone) return; try { res.write(s); } catch { gone = true; } };
  req.on("close", () => { gone = true; });
  let buf = "", content = "", reas = "", tcs = [], usage = null, fin = null, err = null, last = Date.now(), stopped = false;
  const msg = () => { const m = { role: "assistant", content }; if (reas) m.reasoning_content = reas; const t = tcs.filter(Boolean); t.forEach((x, i) => { if (!x.id) x.id = "call_" + i; }); if (t.length) m.tool_calls = t; return { choices: [{ message: m, finish_reason: fin }], usage }; };
  const dec = new TextDecoder(); const rd = up.body.getReader();
  try {
    while (true) {
      const r = await rd.read(); if (r.done) break;
      const chunk = dec.decode(r.value, { stream: true }); w(chunk); buf += chunk;
      const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (let L of lines) {
        L = L.trim(); if (!L.startsWith("data:")) continue; const d = L.slice(5).trim(); if (d === "[DONE]") continue;
        let o; try { o = JSON.parse(d); } catch { continue; }
        if (o.error) { err = o.error.message || "Provider error"; continue; }
        if (o.usage) usage = o.usage; const c = (o.choices || [])[0]; if (!c) continue; const dl = c.delta || c.message || {}; if (c.finish_reason) fin = c.finish_reason;
        if (typeof dl.content === "string") content += dl.content;
        const rr = dl.reasoning_content || dl.reasoning || (Array.isArray(dl.reasoning_details) ? dl.reasoning_details.map(x => x.text || x.summary || "").join("") : ""); if (rr) reas += rr;
        (dl.tool_calls || []).forEach(t => { const i = t.index != null ? t.index : tcs.length; const x = tcs[i] || (tcs[i] = { id: "", type: "function", function: { name: "", arguments: "" } }); if (t.id) x.id = t.id; if (t.function) { if (t.function.name) x.function.name += t.function.name; if (t.function.arguments) x.function.arguments += t.function.arguments; } });
      }
      if (Date.now() - last > 3000) {
        last = Date.now(); await save({ result: { partial: true, content, reasoning: reas } });
        const { data } = await db.from("jobs").select("status").eq("id", id).maybeSingle();
        if (data?.status === "stopped") { stopped = true; ac.abort(); break; }
      }
    }
  } catch (e) { if (!stopped) err = err || String(e.message || e); }
  if (!stopped) await save(err ? { status: "error", error: String(err).slice(0, 400), result: { partial: true, content, reasoning: reas } } : { status: "done", result: msg() });
  w("data: {\"__zdone\":1}\n\n"); try { res.end(); } catch {}
}
