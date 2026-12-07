import { Sandbox } from "e2b";
import { db } from "./db.js";
const PRIV = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1|metadata)/i;
const BUDGET = 230000;
const SERVER_TOOLS = ["list_files", "read_file", "write_file", "shell", "http_request", "web_search", "create_zip", "update_plan"];
const RISKY = /(rm\s+-rf\s+\/(\s|$)|mkfs|:\(\)\s*\{|dd\s+if=|shutdown|reboot)/i;
const now = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const findFile = (files, p) => Object.keys(files).find((k) => k === p || (p && k.endsWith(p)));

export async function work(id, host) {
  const t0 = Date.now();
  const { data } = await db.from("jobs").select("status,result").eq("id", id).maybeSingle();
  if (!data || data.status !== "running") return;
  const R = data.result, cfg = R.__cfg;
  const save = (o) => db.from("jobs").update({ ...o, updated_at: now() }).eq("id", id);
  const stopped = async () => { const { data: d } = await db.from("jobs").select("status").eq("id", id).maybeSingle(); return !d || d.status === "stopped"; };
  const finish = (status, extra) => { const r = { ...R }; delete r.__cfg; return save({ status, result: r, ...(extra || {}) }); };
  let sbx = null;
  const getSbx = async () => {
    if (sbx) return sbx;
    if (!cfg.e2b) throw new Error("NOKEY");
    if (R.sandboxId) { try { sbx = await Sandbox.connect(R.sandboxId, { apiKey: cfg.e2b }); await sbx.setTimeout(600000); } catch { sbx = null; } }
    if (!sbx) { sbx = await Sandbox.create({ apiKey: cfg.e2b, timeoutMs: 600000 }); R.sandboxId = sbx.sandboxId; }
    return sbx;
  };
  for (; R.iter < 64; R.iter++) {
    if (Date.now() - t0 > BUDGET) {
      await save({ result: R });
      try { await fetch("https://" + host + "/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, resume: cfg.tok }) }); }
      catch (e) { await finish("error", { error: "Hand-off failed: " + String(e.message || e) }); }
      return;
    }
    if (await stopped()) return;
    let msg = null, err = null;
    for (let rt = 0; rt < 4; rt++) {
      try { msg = await callModel(cfg, R, save, stopped); err = null; break; }
      catch (e) { err = e; if (e.stop) return; if ((e.st === 400 || e.st === 422) && (cfg.body.reasoning_effort || cfg.body.reasoning)) { delete cfg.body.reasoning_effort; delete cfg.body.reasoning; continue; } if (e.st && e.st < 500 && e.st !== 429 && e.st !== 408) break; await sleep(1500 * (rt + 1)); }
    }
    if (err) { R.live = ""; await finish("error", { error: String(err.message || err).slice(0, 400) }); return; }
    const m = msg.message; let rs = m.reasoning_content || "";
    if (typeof m.content === "string") { const t = m.content.match(/<think>([\s\S]*?)<\/think>/i); if (t) { rs += (rs ? "\n\n" : "") + t[1].trim(); m.content = m.content.replace(/<think>[\s\S]*?<\/think>/i, "").trim(); } }
    if (rs) R.th += (R.th ? "\n\n" : "") + rs;
    R.live = ""; R.liveTh = "";
    const calls = m.tool_calls || [];
    if (!calls.length) { R.content = m.content || ""; await finish("done"); return; }
    if (calls.some((c) => !canServer(c, cfg, R.files))) { R.pending = m; await finish("client"); return; }
    if (typeof m.content === "string" && m.content.trim()) R.steps.push({ kind: "text", text: m.content.trim() });
    R.msgs.push(m);
    for (const c of calls) {
      let a = {}; try { a = JSON.parse(c.function.arguments || "{}"); } catch {}
      const name = c.function.name;
      R.running = { label: name, detail: a.path || a.command || a.query || a.url || "workspace" }; await save({ result: R });
      let out;
      try { out = await runTool(name, a, R, getSbx); }
      catch (e) { out = e.message === "NOKEY" ? "Shell needs an E2B key. Open Settings \u2192 Agent & Shell and add your E2B key, then try again." : "Tool error: " + String(e.message || e); }
      out = typeof out === "string" ? out : JSON.stringify(out);
      const wr = /write|create|save/i.test(name);
      R.steps.push({
        plan: name === "update_plan" ? (a.steps || []).map((x) => ({ t: String(x && typeof x === "object" ? (x.title || x.t || "") : x), done: !!(x && x.done) })) : undefined,
        label: name, detail: a.path || a.command || a.cmd || a.query || a.url || "workspace",
        cmd: a.command || a.cmd || (a.path && name !== "write_file" ? a.path : "") || JSON.stringify(a).slice(0, 1500),
        out: name === "write_file" ? "" : out.slice(0, 3000),
        file: wr && (a.path || a.name || a.filename) ? (a.path || a.name || a.filename) : undefined,
        content: wr && typeof a.content === "string" ? a.content.slice(0, 200000) : undefined,
        zip: name === "create_zip" ? { path: a.path, files: a.files } : undefined, status: "done" });
      R.msgs.push({ role: "tool", tool_call_id: c.id, content: out.slice(0, 100000) });
      R.running = null; await save({ result: R });
    }
  }
  R.content = R.content || "Stopped after 64 steps."; await finish("done");
}

function canServer(c, cfg, files) {
  const n = c?.function?.name; if (!SERVER_TOOLS.includes(n)) return false;
  let a = {}; try { a = JSON.parse(c.function.arguments || "{}"); } catch {}
  if (n === "read_file") { const k = findFile(files, a.path); return !k || files[k] !== null; }
  if (n === "shell") return !cfg.ask && !RISKY.test(String(a.command || ""));
  if (n === "http_request") { const m = String(a.method || "GET").toUpperCase(); return m === "GET" || !cfg.ask; }
  return true;
}

async function runTool(name, a, R, getSbx) {
  const F = R.files;
  if (name === "list_files") return Object.keys(F).join("\n") || "(empty workspace)";
  if (name === "read_file") { const k = findFile(F, a.path); return k ? F[k] : "File not found"; }
  if (name === "write_file") { const p = String(a.path || "untitled.txt"); F[p] = String(a.content ?? ""); R.writes.push({ path: p, content: F[p] }); return "Wrote " + p; }
  if (name === "update_plan") { const st = a.steps || []; return "Plan updated: " + st.filter((x) => x && x.done).length + "/" + st.length + " done"; }
  if (name === "create_zip") {
    const fl = (a.files || []).filter((f) => f && f.path); if (!fl.length) return "Error: no files given. The zip was NOT created.";
    let p = String(a.path || "archive.zip").replace(/["'`$\\]/g, ""); if (!/\.zip$/i.test(p)) p += ".zip";
    return "Created " + p + " containing: " + fl.map((f) => f.path).join(", ");
  }
  if (name === "shell") {
    const s = await getSbx(); let r;
    try { r = await s.commands.run(String(a.command || ""), { cwd: a.cwd || "/home/user", timeoutMs: 120000 }); }
    catch (e) { r = { exitCode: e?.exitCode ?? 1, stdout: e?.stdout || "", stderr: e?.stderr || String(e?.message || e) }; }
    let out = (r.stdout || "") + (r.stderr ? (r.stdout ? "\n" : "") + r.stderr : "");
    if (out.length > 60000) out = out.slice(0, 60000) + "\n\u2026[truncated]";
    return "exit " + (r.exitCode ?? 0) + "\n" + out;
  }
  if (name === "http_request") {
    let u; try { u = new URL(a.url); } catch { return "Bad URL"; }
    if (!/^https?:$/.test(u.protocol) || PRIV.test(u.hostname)) return "That address can't be reached from the server.";
    const m = String(a.method || "GET").toUpperCase(); const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 30000);
    try { const r = await fetch(u.href, { method: m, headers: a.headers || {}, signal: ac.signal, body: m === "GET" || m === "HEAD" ? undefined : (typeof a.body === "string" ? a.body : a.body ? JSON.stringify(a.body) : undefined) });
      return "HTTP " + r.status + "\n" + (await r.text()).slice(0, 100000); } finally { clearTimeout(t); }
  }
  if (name === "web_search") return await search(a.query);
  return "Unknown tool";
}

async function search(q) {
  q = String(q || "");
  const G = async (u, o) => { try { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); const r = await fetch(u, { signal: c.signal, headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36" }, ...(o || {}) }); clearTimeout(t); return await r.text(); } catch { return ""; } };
  const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
  const out = [], seen = {}; const add = (u, t, sn) => { if (!u || !/^https?:/.test(u) || seen[u] || out.length >= 8) return; seen[u] = 1; out.push({ url: u, title: strip(t) || u, snip: strip(sn) }); };
  let m, re, r = await G("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q));
  re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  while ((m = re.exec(r))) { let u = m[1]; const mm = /uddg=([^&]+)/.exec(u); if (mm) u = decodeURIComponent(mm[1]); add(u, m[2], m[3]); }
  if (out.length < 3) { r = await G("https://www.bing.com/search?q=" + encodeURIComponent(q) + "&setlang=en"); re = /<li class="b_algo"[\s\S]*?<h2[^>]*><a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<p[^>]*>([\s\S]*?)<\/p>|<\/li>)/g; while ((m = re.exec(r))) add(m[1].replace(/&amp;/g, "&"), m[2], m[3] || ""); }
  if (!out.length) return "No results for: " + q;
  return out.map((x, i) => "[" + (i + 1) + "] " + x.title + "\n" + x.url + "\n" + x.snip).join("\n\n");
}

async function callModel(cfg, R, save, stopped) {
  const ac = new AbortController();
  const body = { ...cfg.body, messages: R.msgs, stream: true, ...(cfg.tools.length ? { tools: cfg.tools, tool_choice: "auto" } : {}) };
  let up; try { up = await fetch(cfg.url, { method: "POST", headers: { "content-type": "application/json", ...cfg.headers }, body: JSON.stringify(body), signal: ac.signal }); }
  catch (e) { throw e; }
  if (!up.ok) { const t = await up.text().catch(() => ""); const e = new Error(("Provider returned " + up.status + " " + t).slice(0, 400)); e.st = up.status; throw e; }
  const ct = up.headers.get("content-type") || "";
  if (ct.indexOf("event-stream") < 0) { const j = await up.json(); R.usage = j.usage || R.usage; const c = (j.choices || [])[0]; if (!c) throw new Error("Empty reply from provider"); return { message: { role: "assistant", ...c.message } }; }
  let buf = "", content = "", reas = "", tcs = [], last = Date.now(), err = null;
  const dec = new TextDecoder(), rd = up.body.getReader();
  while (true) {
    const r = await rd.read(); if (r.done) break;
    buf += dec.decode(r.value, { stream: true }); const lines = buf.split(/\r?\n/); buf = lines.pop();
    for (let L of lines) {
      L = L.trim(); if (!L.startsWith("data:")) continue; const d = L.slice(5).trim(); if (d === "[DONE]") continue;
      let o; try { o = JSON.parse(d); } catch { continue; }
      if (o.error) { err = o.error.message || "Provider error"; continue; }
      if (o.usage) R.usage = o.usage; const c = (o.choices || [])[0]; if (!c) continue; const dl = c.delta || c.message || {};
      if (typeof dl.content === "string") content += dl.content;
      const rr = dl.reasoning_content || dl.reasoning || (Array.isArray(dl.reasoning_details) ? dl.reasoning_details.map((x) => x.text || x.summary || "").join("") : ""); if (typeof rr === "string" && rr) reas += rr;
      (dl.tool_calls || []).forEach((t) => { const i = t.index != null ? t.index : tcs.length; const x = tcs[i] || (tcs[i] = { id: "", type: "function", function: { name: "", arguments: "" } }); if (t.id) x.id = t.id; if (t.function) { if (t.function.name) x.function.name += t.function.name; if (t.function.arguments) x.function.arguments += t.function.arguments; } });
    }
    if (Date.now() - last > 2500) {
      last = Date.now(); R.live = content; R.liveTh = reas; await save({ result: R });
      if (await stopped()) { ac.abort(); const e = new Error("stopped"); e.stop = 1; throw e; }
    }
  }
  if (err && !content && !tcs.length) throw new Error(err);
  const m = { role: "assistant", content }; if (reas) m.reasoning_content = reas;
  const t = tcs.filter(Boolean); t.forEach((x, i) => { if (!x.id) x.id = "call_" + Date.now().toString(36) + i; }); if (t.length) m.tool_calls = t;
  return { message: m };
}
