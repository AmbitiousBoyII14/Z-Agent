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
  var CSS = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#0b0b10;color:#eee;font:15px system-ui,sans-serif;";
  function screen(html) { var d = document.createElement("div"); d.id = "zx_gate"; d.style.cssText = CSS; d.innerHTML = html; (document.body || document.documentElement).appendChild(d); return d; }
  async function login() {
    var cfg = await (await of("/api/auth")).json();
    var d = screen('<div style="text-align:center;padding:24px;max-width:340px"><div style="font-size:42px">⚡</div><h2 style="margin:8px 0 4px">Zenitsu-Agent</h2><p style="opacity:.7;margin:0 0 22px">Sign in to continue</p>' +
      '<button id="zx_g" style="display:flex;align-items:center;gap:10px;margin:auto;padding:12px 20px;border-radius:24px;border:0;background:#fff;color:#222;font:600 15px system-ui;cursor:pointer"><img src="https://www.google.com/favicon.ico" width="18" height="18" alt="">Continue with Google</button>' +
      (hashErr ? '<p style="color:#f77;margin-top:16px">' + hashErr.replace(/</g, "&lt;") + "</p>" : "") + "</div>");
    d.querySelector("#zx_g").onclick = function () { location.href = cfg.url + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(location.origin + location.pathname); };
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
    var r = await window.fetch("/api/auth?me=1");
    if (r.status === 403) return screen('<div style="text-align:center;padding:24px">This account has been blocked.<br><br><button onclick="localStorage.clear();location.reload()">Sign out</button></div>');
    if (!r.ok) { s = null; localStorage.removeItem(LS); return login(); }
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
