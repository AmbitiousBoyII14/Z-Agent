import { db } from "../lib/db.js";
import { inngest } from "../lib/inngest.js";
export default async function handler(req, res) {
  if (req.method === "GET") {
    const id = req.query.id;
    if (!id) { const { data } = await db.from("chats").select("*").order("created_at", { ascending: false }).limit(50); return res.json(data || []); }
    const [c, m, f] = await Promise.all([
      db.from("chats").select("*").eq("id", id).single(),
      db.from("messages").select("*").eq("chat_id", id).order("id"),
      db.from("files").select("id,name,content").eq("chat_id", id)]);
    return res.json({ chat: c.data, messages: m.data || [], files: f.data || [] });
  }
  if (req.method === "POST") {
    let { chatId, text, model, action } = req.body || {};
    if (action === "stop") { await db.from("chats").update({ status: "stopped" }).eq("id", chatId); return res.json({ ok: true }); }
    if (!text) return res.status(400).json({ error: "text required" });
    if (!chatId) {
      const { data, error } = await db.from("chats").insert({ title: text.slice(0, 60) }).select().single();
      if (error) return res.status(500).json(error);
      chatId = data.id;
    }
    await db.from("chats").update({ status: "running" }).eq("id", chatId);
    await db.from("messages").insert({ chat_id: chatId, role: "user", content: text });
    await inngest.send({ name: "chat/message", data: { chatId, model } });
    return res.json({ chatId });
  }
  res.status(405).end();
}
