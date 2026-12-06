import { db } from "../lib/db.js";
import { requireUser } from "../lib/auth.js";
export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const a = await requireUser(req, res); if (!a) return;
  if (req.method === "GET") {
    const { data } = await db.from("user_data").select("data,updated_at").eq("user_id", a.user.id).maybeSingle();
    return res.json(data || { data: null, updated_at: null });
  }
  if (req.method === "POST") {
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    const updated_at = new Date().toISOString();
    const { error } = await db.from("user_data").upsert({ user_id: a.user.id, data: b?.data || {}, updated_at });
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ ok: true, updated_at });
  }
  res.status(405).end();
}
