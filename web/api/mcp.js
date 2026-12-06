import { requireUser, log } from '../lib/auth.js';
export const config = { api: { bodyParser: false } };
const PRIV = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd]|metadata)/i;
async function raw(req) { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c); }
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const a = await requireUser(req, res); if (!a) return;
  let u; try { u = new URL(String(req.query.u || '')); } catch { return res.status(400).json({ error: 'bad url' }); }
  if (u.protocol !== 'https:' || PRIV.test(u.hostname)) return res.status(400).json({ error: 'only public https:// MCP servers can be proxied' });
  const h = {};
  for (const k of ['content-type', 'accept', 'mcp-session-id', 'mcp-protocol-version', 'last-event-id']) if (req.headers[k]) h[k] = req.headers[k];
  if (req.headers['x-mcp-authorization']) h.authorization = req.headers['x-mcp-authorization'];
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await raw(req);
  await log(a.user.id, 'mcp');
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 55000);
    const r = await fetch(u, { method: req.method, headers: h, body, signal: ctl.signal, redirect: 'follow' });
    const txt = Buffer.from(await r.arrayBuffer()); clearTimeout(t);
    for (const k of ['content-type', 'mcp-session-id']) { const v = r.headers.get(k); if (v) res.setHeader(k, v); }
    res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id');
    return res.status(r.status).send(txt);
  } catch (e) { return res.status(502).json({ error: 'MCP server unreachable: ' + String(e?.message || e) }); }
}
