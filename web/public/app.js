let cur = localStorage.chat || null, timer = null;
const side = document.getElementById("side"), modelEl = document.getElementById("model");
modelEl.value = localStorage.model || "";
const esc = s => (s || "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
async function list() {
  const d = await (await fetch("/api/chat")).json();
  document.getElementById("list").innerHTML = (d || []).map(c => `<div class=ci onclick="open_('${c.id}')">${esc(c.title)}${c.status == "running" ? " ⏳" : ""}</div>`).join("");
}
function newChat() { cur = null; localStorage.removeItem("chat"); side.classList.remove("on"); render({ messages: [], files: [], chat: {} }); }
function open_(id) { cur = id; localStorage.chat = id; side.classList.remove("on"); load(); }
function render(d) {
  let h = "", steps = [];
  const flush = () => { if (steps.length) { h += `<details><summary>Ran ${steps.length} step${steps.length > 1 ? "s" : ""} ›</summary>${steps.join("")}</details>`; steps = []; } };
  for (const m of d.messages) {
    if (m.role == "user") { flush(); h += `<div class=u>${esc(m.content)}</div>`; }
    else if (m.role == "assistant") {
      if (m.content) { flush(); h += `<div class=a>${esc(m.content)}</div>`; }
      (m.tool_calls || []).forEach(t => steps.push(`<div>• ${esc(t.function.name)}<pre>${esc(t.function.arguments)}</pre></div>`));
    } else if (m.role == "tool" && steps.length) steps[steps.length - 1] += `<pre>${esc(m.content.slice(0, 1500))}</pre>`;
  }
  flush();
  (d.files || []).forEach((f, i) => h += `<div class=file>📄 ${esc(f.name)} <button onclick="dl(${i})">Save</button></div>`);
  const running = d.chat && d.chat.status == "running";
  if (running) h += `<div class=a>⏳ Working… you can close this page and come back. <button onclick="stop()">■ Stop</button></div>`;
  const log = document.getElementById("log"); log.innerHTML = h; log.scrollTop = 1e9; window._files = d.files || [];
  clearTimeout(timer); if (running) timer = setTimeout(load, 2500);
}
async function load() { if (!cur) return render({ messages: [], files: [], chat: {} }); render(await (await fetch("/api/chat?id=" + cur)).json()); list(); }
async function send() {
  const t = document.getElementById("t"), text = t.value.trim(); if (!text) return;
  t.value = ""; localStorage.model = modelEl.value;
  const r = await (await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: cur, text, model: modelEl.value || undefined }) })).json();
  if (r.chatId) { cur = r.chatId; localStorage.chat = cur; } load();
}
async function stop() { await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: cur, action: "stop" }) }); load(); }
function dl(i) { const f = window._files[i], a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([f.content])); a.download = f.name; a.click(); }
document.getElementById("t").addEventListener("keydown", e => { if (e.key == "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
list(); load();

// ---- Model settings ----
const PRESETS = { openrouter: ["https://openrouter.ai/api/v1", "deepseek/deepseek-chat"], deepseek: ["https://api.deepseek.com/v1", "deepseek-chat"], openai: ["https://api.openai.com/v1", "gpt-4o-mini"], groq: ["https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"], custom: ["", ""] };
const $ = id => document.getElementById(id);
async function openSettings() {
  const s = await (await fetch("/api/settings")).json();
  $("sProv").value = s.provider || "openrouter"; $("sBase").value = s.baseUrl || PRESETS[$("sProv").value][0];
  $("sModel").value = s.model || PRESETS[$("sProv").value][1]; $("sKey").value = "";
  $("sKey").placeholder = s.hasKey ? "Saved: " + s.keyMasked + " (paste to change)" : "Paste API key";
  $("sMsg").textContent = ""; $("settings").style.display = "flex";
}
function closeSettings() { $("settings").style.display = "none"; }
function pickProv() { const p = PRESETS[$("sProv").value]; $("sBase").value = p[0]; $("sModel").value = p[1]; }
async function saveSettings() {
  await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: $("sProv").value, baseUrl: $("sBase").value.trim(), model: $("sModel").value.trim(), apiKey: $("sKey").value.trim() || undefined }) });
  modelEl.value = ""; localStorage.model = ""; $("sMsg").textContent = "Saved ✓"; setTimeout(openSettings, 600);
}
async function deleteKey() { if (!confirm("Delete saved API key?")) return; await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete" }) }); openSettings(); }
async function exportSettings() { const s = await (await fetch("/api/settings?export=1")).json(); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(s, null, 2)])); a.download = "z-agent-settings.json"; a.click(); }
function importSettings(f) { const r = new FileReader(); r.onload = async () => { await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "import", data: JSON.parse(r.result) }) }); openSettings(); }; r.readAsText(f); }
