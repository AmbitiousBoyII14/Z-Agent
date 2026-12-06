import { db } from "./db.js";
const key = uid => uid ? "__z_settings__:" + uid : "__z_settings__";
export async function getSettings(uid) {
  const { data } = await db.from("files").select("id,content").is("chat_id", null).eq("name", key(uid)).limit(1);
  try { return data && data[0] ? JSON.parse(data[0].content) : {}; } catch { return {}; }
}
export async function saveSettings(s, uid) {
  const { data } = await db.from("files").select("id").is("chat_id", null).eq("name", key(uid)).limit(1);
  const content = JSON.stringify(s);
  if (data && data[0]) await db.from("files").update({ content }).eq("id", data[0].id);
  else await db.from("files").insert({ chat_id: null, name: key(uid), content });
}
