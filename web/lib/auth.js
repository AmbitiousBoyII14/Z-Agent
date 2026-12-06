import { db } from "./db.js";
export async function requireUser(req, res) {
  const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!t) { res.status(401).json({ error: "login required", code: 401, out: "Please sign in again." }); return null; }
  const { data, error } = await db.auth.getUser(t);
  if (error || !data?.user) { res.status(401).json({ error: "session expired", code: 401, out: "Session expired, please sign in again." }); return null; }
  const u = data.user, md = u.user_metadata || {};
  let { data: p } = await db.from("profiles").select("*").eq("id", u.id).maybeSingle();
  if (!p) {
    const { count } = await db.from("profiles").select("id", { count: "exact", head: true });
    const adm = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
    p = { id: u.id, email: u.email, name: md.full_name || md.name || "", avatar: md.avatar_url || md.picture || "",
      is_admin: adm ? adm === String(u.email || "").toLowerCase() : !count, banned: false };
    await db.from("profiles").insert(p);
    await db.from("activity").insert({ user_id: u.id, kind: "signup" });
  }
  if (p.banned) { res.status(403).json({ error: "banned", code: 403, out: "This account has been blocked." }); return null; }
  await db.from("profiles").update({ last_seen: new Date().toISOString() }).eq("id", u.id);
  return { user: u, profile: p };
}
export async function log(userId, kind) { try { await db.from("activity").insert({ user_id: userId, kind }); } catch {} }
