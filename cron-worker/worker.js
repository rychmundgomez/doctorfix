/**
 * DoctorFix daily job runner (Cloudflare Worker with a cron trigger).
 * Every 15 minutes it asks the CRM to run its daily job. The CRM decides what is due:
 *   - pickup reminders at the hour chosen in Settings → Notifications
 *   - the closing summary SMS at the closing hour (if switched on)
 *
 * Setup (once):
 *  1. Pick a long random text for the secret.
 *  2. Cloudflare Pages project → Settings → Variables and Secrets → add CRON_SECRET = that text. Redeploy the site.
 *  3. In this folder:  npx wrangler deploy
 *     then:            npx wrangler secret put CRON_SECRET   (paste the same text)
 *  4. If your site address is different, change SITE_URL in wrangler.toml and deploy again.
 * Test it any time:   npx wrangler dev --test-scheduled   then open http://localhost:8787/__scheduled
 */
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env));
  },
  // Visiting the worker URL shows the last run result (no secrets exposed).
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/run' && request.headers.get('X-Cron-Secret') === env.CRON_SECRET) return Response.json(await run(env));
    return new Response('DoctorFix daily job runner is installed.', { headers: { 'Content-Type': 'text/plain' } });
  },
};

async function run(env) {
  const site = String(env.SITE_URL || '').replace(/\/+$/, '');
  const res = await fetch(`${site}/api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Cron-Secret': env.CRON_SECRET || '' },
    body: JSON.stringify({ action: 'cron.run', data: {} }),
  });
  const out = await res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
  console.log('daily job', JSON.stringify(out));
  return out;
}
