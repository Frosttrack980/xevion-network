import { corsPreflightResponse, createJsonResponder, fetchLiveTonMarketPrice } from '../_shared/config.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'GET, POST, OPTIONS');
  const json = createJsonResponder(req, 'GET, POST, OPTIONS');
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const price = await fetchLiveTonMarketPrice();
  if (price === null) {
    return json({ error: 'Market price unavailable' }, 502, { 'Cache-Control': 'no-store' });
  }

  return json(
    { price },
    200,
    { 'Cache-Control': 'public, max-age=15, stale-while-revalidate=30' },
  );
});
