import { corsPreflightResponse, createJsonResponder } from '../_shared/config.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'GET, OPTIONS');
  const json = createJsonResponder(req, 'GET, OPTIONS');
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  try {
    const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd');
    if (!response.ok) {
      return json({ error: 'Market price unavailable' }, 502);
    }

    const data: unknown = await response.json();
    const price = (data as { ['the-open-network']?: { usd?: number } })['the-open-network']?.usd;
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
      return json({ error: 'Market price unavailable' }, 502);
    }

    return json({ price });
  } catch {
    return json({ error: 'Market price unavailable' }, 502);
  }
});

