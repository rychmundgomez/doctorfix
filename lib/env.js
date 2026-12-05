// Cloudflare passes env vars per request (no process.env). The API handler calls setEnv() first.
export const env = {};
export function setEnv(e) { Object.assign(env, e); }
