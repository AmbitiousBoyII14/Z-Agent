import { serve } from "inngest/express";
import { inngest, agentLoop } from "../lib/inngest.js";
export default serve({ client: inngest, functions: [agentLoop] });
