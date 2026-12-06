import { Sandbox } from 'e2b';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ code: 1, out: 'POST only' });
  const apiKey = (req.headers['x-e2b-key'] || process.env.E2B_API_KEY || '').trim();
  if (!apiKey) return res.status(200).json({ code: 127, out: 'Shell is not configured on this site (missing E2B_API_KEY).' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const cmd = String(body?.cmd || ''); const cwd = String(body?.cwd || '') || '/home/user';
  let sid = String(body?.sandboxId || '');
  if (!cmd) return res.status(200).json({ code: 1, out: 'Empty command' });
  if (cmd.length > 20000) return res.status(200).json({ code: 1, out: 'Command too long' });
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
