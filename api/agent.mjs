// Vercel Function: the hosted planner (agent/service.mjs). Off unless AGENT_PROVIDER is set on the server.
import { createService } from '../agent/service.mjs';
const handle = createService({ log: (x) => console.log(JSON.stringify(x)) });
export const GET = (request) => handle(request);
export const POST = (request) => handle(request);
