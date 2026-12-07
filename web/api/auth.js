import { requireUser, log } from "../lib/auth.js";
import { db } from "../lib/db.js";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const url = process.env.SUPABASE_URL;
  if (req.method === "GET" && req.query.diag === "1") {
    const out = { url: !!url, service_key: !!process.env.SUPABASE_SERVICE_KEY, admin_email: !!process.env.ADMIN_EMAIL };
    try { const { error } = await db.from("profiles").select("id", { head: true, count: "exact" }); out.db = error ? String(error.message).slice(0, 160) : "ok"; } catch (e) { out.db = String(e.message).slice(0, 160); }
    try { const { error } = await db.auth.admin.listUsers({ page: 1, perPage: 1 }); out.auth_admin = error ? String(error.message).slice(0, 160) : "ok"; } catch (e) { out.auth_admin = String(e.message).slice(0, 160); }
    return res.json(out);
  }
  if (req.method === "GET" && req.query.me !== "1") return res.json({ url });
  if (req.method === "GET") {
    const a = await requireUser(req, res); if (!a) return;
    await log(a.user.id, "open");
    const { id, email, name, avatar, is_admin } = a.profile;
    return res.json({ id, email, name, avatar, is_admin });
  }
  if (req.method === "POST") {
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    if (!b?.refresh_token) return res.status(400).json({ error: "refresh_token required" });
    const r = await fetch(url + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_SERVICE_KEY },
      body: JSON.stringify({ refresh_token: b.refresh_token }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(401).json({ error: j.error_description || j.msg || "refresh failed" });
    return res.json({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600) });
  }
  res.status(405).end();
}
