import { createClient } from 'npm:@supabase/supabase-js@2';
// admin-spin-action: update spin prize probabilities with validation

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Secret',
};

const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const expectedSecret = Deno.env.get('ADMIN_SECRET');
    if (!expectedSecret || req.headers.get('x-admin-secret') !== expectedSecret) {
      return response({ error: 'Unauthorized' }, 401);
    }

    if (req.method !== 'POST') {
      return response({ error: 'Method not allowed' }, 405);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const body = await req.json().catch(() => null) as {
      prizes?: unknown;
    } | null;

    if (!body || !Array.isArray(body.prizes) || body.prizes.length === 0) {
      return response({ error: 'Prizes array is required' }, 400);
    }

    const updates: { id: string; probability: number }[] = [];
    for (const entry of body.prizes) {
      if (!entry || typeof entry !== 'object') {
        return response({ error: 'Invalid prize entry' }, 400);
      }
      const { id, probability } = entry as { id?: unknown; probability?: unknown };
      if (typeof id !== 'string') {
        return response({ error: 'Each prize must have a valid id' }, 400);
      }
      if (typeof probability !== 'number' || !Number.isFinite(probability) || probability < 0 || probability > 100) {
        return response({ error: 'Each probability must be a number between 0 and 100' }, 400);
      }
      updates.push({ id, probability });
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: allPrizes, error: fetchError } = await supabase
      .from('spin_prizes')
      .select('id, is_active, probability')
      .order('prize_order', { ascending: true });

    if (fetchError) {
      console.error('Spin prizes fetch failed:', fetchError);
      return response({ error: 'Could not load spin prizes' }, 500);
    }

    if (!allPrizes || allPrizes.length === 0) {
      return response({ error: 'No spin prizes found' }, 404);
    }

    const updateMap = new Map(updates.map((u) => [u.id, u.probability]));
    const newProbabilities = allPrizes.map((prize) => {
      const updated = updateMap.get(prize.id);
      return updated !== undefined ? updated : Number(prize.probability);
    });

    const total = newProbabilities.reduce((sum, p) => sum + p, 0);
    const rounded = Math.round(total * 100) / 100;
    if (rounded !== 100) {
      return response({
        error: `Probabilities must total exactly 100%. Current total: ${rounded.toFixed(2)}%`,
      }, 400);
    }

    for (const { id, probability } of updates) {
      const { error: updateError } = await supabase
        .from('spin_prizes')
        .update({ probability })
        .eq('id', id);

      if (updateError) {
        console.error('Spin prize update failed:', updateError);
        return response({ error: 'Could not update spin probabilities' }, 500);
      }
    }

    const { data: refreshedPrizes, error: refreshError } = await supabase
      .from('spin_prizes')
      .select('*')
      .order('prize_order', { ascending: true });

    if (refreshError) {
      return response({ prizes: [] });
    }

    return response({ prizes: refreshedPrizes ?? [] });
  } catch (error) {
    console.error('admin-spin-action error:', error);
    return response({ error: 'Could not update spin probabilities' }, 500);
  }
});
