(function () {
  var LS = "zx_session", SKIP = /^(zx_session|zx_synced|kFontData)$/, of = window.fetch.bind(window);
  var s = null; try { s = JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) {}
  var hashErr = "";
  if (location.hash.indexOf("access_token=") > -1 || location.hash.indexOf("error=") > -1) {
    var p = new URLSearchParams(location.hash.slice(1));
    if (p.get("access_token")) {
      s = { access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_at: Math.floor(Date.now() / 1000) + (+p.get("expires_in") || 3600) };
      localStorage.setItem(LS, JSON.stringify(s)); sessionStorage.setItem("zx_fresh", "1");
    } else hashErr = p.get("error_description") || p.get("error") || "Sign-in failed";
    history.replaceState(null, "", location.pathname + location.search);
  }
  function save() { localStorage.setItem(LS, JSON.stringify(s)); }
  var refreshing = null;
  async function token() {
    if (!s) return null;
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    if (!refreshing) refreshing = (async function () {
      var r = await of("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
      if (!r.ok) { s = null; localStorage.removeItem(LS); return null; }
      s = await r.json(); save(); return s.access_token;
    })().finally(function () { refreshing = null; });
    return refreshing;
  }
  window.__zToken = token;
  window.fetch = async function (input, init) {
    init = init || {};
    var url = typeof input === "string" ? input : (input && input.url) || String(input), abs;
    try { abs = new URL(url, location.href); } catch (e) { return of(input, init); }
    if (abs.origin === location.origin && abs.pathname.indexOf("/api/") === 0 && abs.pathname !== "/api/auth") {
      var h = new Headers(init.headers || (typeof input !== "string" && input.headers) || {});
      var t = await token(); if (t) h.set("Authorization", "Bearer " + t);
      var e2b = localStorage.getItem("zx_e2b"); if (e2b) h.set("x-e2b-key", e2b);
      return of(input, Object.assign({}, init, { headers: h }));
    }
    if (abs.protocol === "https:" && abs.origin !== location.origin && /\/(mcp|sse)\/?$/.test(abs.pathname)) {
      try { return await of(input, init); } catch (err) {
        var h2 = new Headers(init.headers || {}), au = h2.get("Authorization");
        h2.delete("Authorization"); if (au) h2.set("x-mcp-authorization", au);
        var t2 = await token(); if (t2) h2.set("Authorization", "Bearer " + t2);
        return of("/api/mcp?u=" + encodeURIComponent(abs.href), Object.assign({}, init, { headers: h2 }));
      }
    }
    return of(input, init);
  };
  function snap() { var o = {}; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (!SKIP.test(k)) o[k] = localStorage.getItem(k); } return o; }
  var last = "";
  async function push() {
    if (!s) return; var d = snap(), j = JSON.stringify(d); if (j === last) return;
    if (j.length > 3800000) return;
    try { var r = await window.fetch("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: d }) });
      if (r.ok) { last = j; localStorage.setItem("zx_synced", (await r.json()).updated_at); } } catch (e) {}
  }
  var CSS = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 30% 20%,#2a1f4d 0,#0b0b10 55%),#0b0b10;color:#eee;font:15px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px;box-sizing:border-box;";
  var STY = "<style>@keyframes zxspin{to{transform:rotate(360deg)}}@keyframes zxin{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}#zx_gate .zxc{width:100%;max-width:360px;text-align:center;padding:34px 26px;border-radius:22px;background:rgba(22,22,32,.82);border:1px solid rgba(255,255,255,.08);box-shadow:0 20px 60px rgba(0,0,0,.55);backdrop-filter:blur(12px);animation:zxin .35s ease}#zx_gate .zxl{width:72px;height:72px;margin:0 auto 14px;border-radius:20px;display:flex;align-items:center;justify-content:center;font-size:38px;background:linear-gradient(135deg,#facc15,#f97316);box-shadow:0 8px 30px rgba(250,204,21,.35)}#zx_gate h2{margin:0 0 6px;font-size:24px;letter-spacing:.3px}#zx_gate .zxs{opacity:.65;margin:0 0 26px;font-size:14px}#zx_gate .zxb{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;padding:14px 18px;border-radius:14px;border:0;background:#fff;color:#1f1f1f;font:600 15px system-ui;cursor:pointer;transition:transform .1s,box-shadow .2s;box-shadow:0 4px 14px rgba(0,0,0,.3)}#zx_gate .zxb:active{transform:scale(.98)}#zx_gate .zxb[disabled]{opacity:.7}#zx_gate .zxe{margin-top:18px;padding:10px 12px;border-radius:10px;background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.35);color:#fca5a5;font-size:13px;text-align:left;word-break:break-word}#zx_gate .zxf{margin-top:22px;font-size:11px;opacity:.4}#zx_gate .zxsp{width:34px;height:34px;margin:6px auto 0;border:3px solid rgba(255,255,255,.15);border-top-color:#facc15;border-radius:50%;animation:zxspin .8s linear infinite}</style>";
  var G = '<svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  function screen(html) { var d = document.getElementById("zx_gate"); if (!d) { d = document.createElement("div"); d.id = "zx_gate"; d.style.cssText = CSS; (document.body || document.documentElement).appendChild(d); } d.innerHTML = STY + '<div class="zxc">' + html + "</div>"; return d; }
  var HEAD = '<div class="zxl">\u26a1</div><h2>Zenitsu-Agent</h2>';
  function loading(msg) { screen(HEAD + '<p class="zxs">' + msg + '</p><div class="zxsp"></div>'); }
  async function login() {
    var cfg = {}; try { cfg = await (await of("/api/auth")).json(); } catch (e) {}
    var d = screen(HEAD + '<p class="zxs">Your AI agent, everywhere. Sign in to continue.</p>' +
      '<button id="zx_g" class="zxb">' + G + 'Continue with Google</button>' +
      (hashErr ? '<div class="zxe">\u26a0\ufe0f ' + hashErr.replace(/</g, "&lt;") + "</div>" : "") +
      '<div class="zxf">Your chats and keys stay private to your account.</div>');
    d.querySelector("#zx_g").onclick = function () {
      if (!cfg.url) { hashErr = "Server is missing SUPABASE_URL."; return login(); }
      this.disabled = true; this.innerHTML = '<div class="zxsp" style="width:18px;height:18px;margin:0;border-width:2px"></div>Opening Google\u2026';
      location.href = cfg.url + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(location.origin + location.pathname);
    };
  }
  async function signOut() {
    await push(); var keep = localStorage.getItem("kFontData");
    localStorage.clear(); sessionStorage.clear(); if (keep) try { localStorage.setItem("kFontData", keep); } catch (e) {}
    location.reload();
  }
  function account(me) {
    if (document.getElementById("zx_acc")) return;
    var b = document.createElement("div"); b.id = "zx_acc";
    b.style.cssText = "position:fixed;left:10px;bottom:80px;z-index:2147483646;width:34px;height:34px;border-radius:50%;overflow:hidden;opacity:.85;cursor:pointer;box-shadow:0 2px 8px #0008;background:#555 center/cover;";
    if (me.avatar) b.style.backgroundImage = "url('" + me.avatar + "')"; else { b.textContent = (me.email || "?")[0].toUpperCase(); b.style.cssText += "color:#fff;text-align:center;line-height:34px;font:600 16px/34px system-ui"; }
    b.onclick = function () {
      var old = document.getElementById("zx_panel"); if (old) return old.remove();
      var k = localStorage.getItem("zx_e2b") || "", p = document.createElement("div"); p.id = "zx_panel";
      p.style.cssText = "position:fixed;left:10px;bottom:122px;z-index:2147483646;width:280px;background:#16161d;color:#eee;border:1px solid #333;border-radius:12px;padding:14px;font:14px system-ui;box-shadow:0 6px 24px #000a";
      p.innerHTML = '<div style="font-weight:600">' + (me.name || "").replace(/</g, "") + '</div><div style="opacity:.6;font-size:12px;margin-bottom:12px">' + (me.email || "") + "</div>" +
        '<label style="font-size:12px;opacity:.8">E2B key (for the cloud shell)</label><input id="zx_k" type="password" placeholder="' + (k ? "Saved: e2b_••••" + k.slice(-4) : "e2b_…") + '" style="width:100%;box-sizing:border-box;margin:4px 0 6px;padding:8px;border-radius:8px;border:1px solid #444;background:#0b0b10;color:#eee">' +
        '<div style="display:flex;gap:6px"><button id="zx_ks" style="flex:1;padding:7px;border:0;border-radius:8px;background:#3b82f6;color:#fff">Save</button>' + (k ? '<button id="zx_kd" style="padding:7px;border:0;border-radius:8px;background:#333;color:#eee">Remove</button>' : "") + "</div>" +
        '<a href="https://e2b.dev/dashboard?tab=keys" target="_blank" style="display:block;font-size:12px;color:#8ab4ff;margin:6px 0 12px">Get a free E2B key</a>' +
        (me.is_admin ? '<a href="/admin" style="display:block;padding:8px;border-radius:8px;background:#222;color:#eee;text-decoration:none;margin-bottom:6px">🛡️ Admin panel</a>' : "") +
        '<button id="zx_out" style="width:100%;padding:8px;border:0;border-radius:8px;background:#3a1f1f;color:#f99">Sign out</button>';
      document.body.appendChild(p);
      p.querySelector("#zx_ks").onclick = function () { var v = p.querySelector("#zx_k").value.trim(); if (v) { localStorage.setItem("zx_e2b", v); sessionStorage.removeItem("__kSbx"); } p.remove(); };
      var del = p.querySelector("#zx_kd"); if (del) del.onclick = function () { localStorage.removeItem("zx_e2b"); p.remove(); };
      p.querySelector("#zx_out").onclick = signOut;
    };
    document.body.appendChild(b);
  }
  async function start() {
    if (!s) return login();
    loading("Signing you in\u2026");
    var r = await window.fetch("/api/auth?me=1");
    if (r.status === 403) return screen('<div style="text-align:center;padding:24px">This account has been blocked.<br><br><button onclick="localStorage.clear();location.reload()">Sign out</button></div>');
    if (!r.ok) { var ej = {}; try { ej = await r.json(); } catch (e) {} hashErr = (ej.out || "Sign-in failed") + (ej.detail ? " (" + ej.detail + ")" : " [HTTP " + r.status + "]"); s = null; localStorage.removeItem(LS); return login(); }
    var me = await r.json();
    try {
      var sv = await (await window.fetch("/api/sync")).json(), mine = localStorage.getItem("zx_synced") || "";
      if (sv && sv.data && sv.updated_at && (sessionStorage.getItem("zx_fresh") || sv.updated_at > mine)) {
        Object.keys(sv.data).forEach(function (k) { try { localStorage.setItem(k, sv.data[k]); } catch (e) {} });
        localStorage.setItem("zx_synced", sv.updated_at);
      }
      sessionStorage.removeItem("zx_fresh"); last = JSON.stringify(snap());
    } catch (e) {}
    var g = document.getElementById("zx_gate"); if (g) g.remove();
    if (window.__zBoot) window.__zBoot();
    setTimeout(function () { account(me); }, 400);
    setInterval(push, 20000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") push(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
