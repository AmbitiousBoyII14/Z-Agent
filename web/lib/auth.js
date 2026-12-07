import { db } from "./db.js";
export async function requireUser(req, res) {
  const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!t) { res.status(401).json({ error: "login required", code: 401, out: "Please sign in again." }); return null; }
  let data, error;
  try { ({ data, error } = await db.auth.getUser(t)); } catch (e) { error = e; }
  if (error || !data?.user) {
    const detail = String(error?.message || "no user").slice(0, 160);
    console.error("auth getUser failed:", detail);
    res.status(401).json({ error: "session expired", code: 401, out: "Couldn't verify your sign-in.", detail }); return null;
  }
  const u = data.user, md = u.user_metadata || {};
  const { data: p0, error: pe } = await db.from("profiles").select("*").eq("id", u.id).maybeSingle();
  if (pe) { console.error("profiles read failed:", pe.message); res.status(500).json({ error: "db", code: 500, out: "Database not ready.", detail: String(pe.message).slice(0, 160) }); return null; }
  let p = p0;
  if (!p) {
    const { count } = await db.from("profiles").select("id", { count: "exact", head: true });
    const adm = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
    p = { id: u.id, email: u.email, name: md.full_name || md.name || "", avatar: md.avatar_url || md.picture || "",
      is_admin: adm ? adm === String(u.email || "").toLowerCase() : !count, banned: false };
    const { error: ie } = await db.from("profiles").insert(p);
    if (ie) { console.error("profile insert failed:", ie.message); res.status(500).json({ error: "db", code: 500, out: "Couldn't create your account.", detail: String(ie.message).slice(0, 160) }); return null; }
    await db.from("activity").insert({ user_id: u.id, kind: "signup" });
  }
  if (p.banned) { res.status(403).json({ error: "banned", code: 403, out: "This account has been blocked." }); return null; }
  await db.from("profiles").update({ last_seen: new Date().toISOString() }).eq("id", u.id);
  return { user: u, profile: p };
}
export async function log(userId, kind) { try { await db.from("activity").insert({ user_id: userId, kind }); } catch {} }
