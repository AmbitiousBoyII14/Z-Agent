import { Sandbox } from 'e2b';
import { requireUser, log } from '../lib/auth.js';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ code: 1, out: 'POST only' });
  const a = await requireUser(req, res); if (!a) return;
  const apiKey = String(req.headers['x-e2b-key'] || '').trim();
  if (!apiKey) return res.status(200).json({ code: 127, out: 'Add your own E2B key first: tap your profile picture (bottom-left) → E2B key → Save. Get a free key at https://e2b.dev/dashboard?tab=keys' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const cmd = String(body?.cmd || ''); const cwd = String(body?.cwd || '') || '/home/user';
  let sid = String(body?.sandboxId || '');
  if (!cmd) return res.status(200).json({ code: 1, out: 'Empty command' });
  if (cmd.length > 20000) return res.status(200).json({ code: 1, out: 'Command too long' });
  await log(a.user.id, 'shell');
  try {
    let sbx = null;
    if (sid) { try { sbx = await Sandbox.connect(sid, { apiKey }); await sbx.setTimeout(10 * 60 * 1000); } catch { sbx = null; } }
    if (!sbx) { sbx = await Sandbox.create({ apiKey, timeoutMs: 10 * 60 * 1000 }); sid = sbx.sandboxId; }
    let r;
    try { r = await sbx.commands.run(cmd, { cwd, timeoutMs: 50000 }); }
    catch (e) { r = { exitCode: e?.exitCode ?? 1, stdout: e?.stdout || '', stderr: e?.stderr || String(e?.message || e) }; }
    let out = (r.stdout || '') + (r.stderr ? (r.stdout ? '\n' : '') + r.stderr : '');
    if (out.length > 60000) out = out.slice(0, 60000) + '\n…[truncated]';
    return res.status(200).json({ code: r.exitCode ?? 0, out, sandboxId: sid });
  } catch (e) {
    return res.status(200).json({ code: 1, out: 'Sandbox error: ' + String(e?.message || e), sandboxId: '' });
  }
}
