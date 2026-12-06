import { Inngest } from "inngest";
import { db } from "./db.js";
import { getSettings } from "./settings.js";
export const inngest = new Inngest({ id: "z-agent" });
const MAX_STEPS = 12;
const TOOLS = [
  { type: "function", function: { name: "fetch_url", description: "Fetch a web page and return its text", parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] } } },
  { type: "function", function: { name: "write_file", description: "Save a text file for the user", parameters: { type: "object", properties: { name: { type: "string" }, content: { type: "string" } }, required: ["name", "content"] } } }
];
async function callModel(messages, model) {
  const s = await getSettings();
  const base = (s.baseUrl || process.env.MODEL_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
  const key = s.apiKey || process.env.MODEL_API_KEY;
  if (!key) throw new Error("No API key yet. Tap ⚙️ Settings and paste your model API key.");
  const r = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ model: model || s.model || process.env.MODEL_NAME, messages, tools: TOOLS })
  });
  if (!r.ok) throw new Error("Provider returned " + r.status + ": " + (await r.text()).slice(0, 300));
  return (await r.json()).choices[0].message;
}
async function runTool(chatId, name, args) {
  if (name === "fetch_url") {
    const t = await (await fetch(args.url)).text();
    return t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 8000);
  }
  if (name === "write_file") {
    await db.from("files").insert({ chat_id: chatId, name: args.name, content: args.content });
    return "Saved " + args.name;
  }
  return "Unknown tool";
}
export const agentLoop = inngest.createFunction(
  { id: "agent-loop", concurrency: { key: "event.data.chatId", limit: 1 } },
  { event: "chat/message" },
  async ({ event, step }) => {
    const { chatId, model } = event.data;
    for (let i = 0; i < MAX_STEPS; i++) {
      const stop = await step.run("check-stop-" + i, async () => {
        const { data } = await db.from("chats").select("status").eq("id", chatId).single();
        return data?.status === "stopped";
      });
      if (stop) return { stopped: true };
      const done = await step.run("turn-" + i, async () => {
        const { data: rows } = await db.from("messages").select("role,content,tool_calls,tool_call_id").eq("chat_id", chatId).order("id");
        const msgs = [{ role: "system", content: "You are Z - Agent. Give a short update, then use tools step by step. Save deliverables with write_file." },
          ...rows.map(m => ({ role: m.role, content: m.content, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}), ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}) }))];
        let msg;
        try { msg = await callModel(msgs, model); }
        catch (e) { await db.from("messages").insert({ chat_id: chatId, role: "assistant", content: "⚠️ " + e.message }); return true; }
        await db.from("messages").insert({ chat_id: chatId, role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls || null });
        if (!msg.tool_calls?.length) return true;
        for (const tc of msg.tool_calls) {
          let out; try { out = await runTool(chatId, tc.function.name, JSON.parse(tc.function.arguments || "{}")); } catch (e) { out = "Error: " + e.message; }
          await db.from("messages").insert({ chat_id: chatId, role: "tool", content: String(out), tool_call_id: tc.id });
        }
        return false;
      });
      if (done) break;
    }
    await step.run("finish", async () => {
      const { data } = await db.from("chats").select("status").eq("id", chatId).single();
      if (data?.status !== "stopped") await db.from("chats").update({ status: "done" }).eq("id", chatId);
    });
  }
);
