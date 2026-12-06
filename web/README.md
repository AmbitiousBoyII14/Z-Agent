# Z - Agent (web)
Chat UI on Vercel, agent loop as Inngest background steps, chats saved in Supabase. Tasks keep running after you close the page.

Setup:
1. Supabase → SQL editor → run `schema.sql`.
2. Vercel env vars: SUPABASE_URL, SUPABASE_SERVICE_KEY, MODEL_API_KEY, MODEL_NAME, MODEL_BASE_URL (OpenAI-compatible, default OpenRouter), INNGEST_EVENT_KEY, INNGEST_SIGNING_KEY.
3. Inngest → Apps → sync `https://<your-site>/api/inngest`.
