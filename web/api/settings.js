import { getSettings, saveSettings } from "../lib/settings.js";
import { requireUser } from "../lib/auth.js";
const mask = k => k ? k.slice(0, 6) + "••••" + k.slice(-4) : "";
export default async function handler(req, res) {
  const a = await requireUser(req, res); if (!a) return; const uid = a.user.id;
  if (req.method === "GET") {
    const s = await getSettings(uid);
    if (req.query.export === "1") return res.json(s);
    return res.json({ provider: s.provider || "", baseUrl: s.baseUrl || "", model: s.model || "", keyMasked: mask(s.apiKey), hasKey: !!s.apiKey });
  }
  if (req.method === "POST") {
    const b = req.body || {}, s = await getSettings(uid);
    if (b.action === "delete") { delete s.apiKey; }
    else if (b.action === "import") { Object.assign(s, b.data || {}); }
    else {
      for (const k of ["provider", "baseUrl", "model"]) if (b[k] !== undefined) s[k] = b[k];
      if (b.apiKey) s.apiKey = b.apiKey.trim();
    }
    await saveSettings(s, uid);
    return res.json({ ok: true });
  }
  res.status(405).end();
}
