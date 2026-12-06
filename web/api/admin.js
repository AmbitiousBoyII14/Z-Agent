import { db } from "../lib/db.js";
import { requireUser } from "../lib/auth.js";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const a = await requireUser(req, res); if (!a) return;
  if (!a.profile.is_admin) return res.status(403).json({ error: "admins only" });
  if (req.method === "GET") {
    const { data: users } = await db.from("profiles").select("*").order("last_seen", { ascending: false }).limit(1000);
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const { data: act } = await db.from("activity").select("user_id,kind").gte("created_at", since).limit(50000);
    const per = {}; for (const r of act || []) { const o = per[r.user_id] ||= { open: 0, shell: 0, mcp: 0 }; if (o[r.kind] !== undefined) o[r.kind]++; }
    const now = Date.now(), day = new Date(); day.setUTCHours(0, 0, 0, 0);
    const list = (users || []).map(u => ({ ...u, week: per[u.id] || { open: 0, shell: 0, mcp: 0 } }));
    return res.json({
      stats: { total: list.length,
        today: list.filter(u => new Date(u.last_seen) >= day).length,
        week: list.filter(u => now - new Date(u.last_seen) < 7 * 864e5).length,
        newWeek: list.filter(u => now - new Date(u.created_at) < 7 * 864e5).length },
      users: list, me: a.user.id });
  }
  if (req.method === "POST") {
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    const { action, id } = b || {};
    if (!id || id === a.user.id) return res.status(400).json({ error: "invalid user" });
    if (action === "ban" || action === "unban") await db.from("profiles").update({ banned: action === "ban" }).eq("id", id);
    else if (action === "delete") { const { error } = await db.auth.admin.deleteUser(id); if (error) return res.status(500).json({ error: error.message }); }
    else return res.status(400).json({ error: "unknown action" });
    return res.json({ ok: true });
  }
  res.status(405).end();
}
