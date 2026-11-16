import { createClient } from 'npm:@supabase/supabase-js@2';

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
      action?: unknown;
      enabled?: unknown;
      minimumWithdrawalTon?: unknown;
      profileId?: unknown;
      updatedBy?: unknown;
    } | null;

    if (!body || typeof body.action !== 'string') {
      return response({ error: 'Action is required' }, 400);
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    if (body.action === 'update-free-withdrawal') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;

      const { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({
          free_withdrawal_enabled: body.enabled,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select('id, free_withdrawal_enabled, minimum_withdrawal_ton, updated_at, updated_by')
        .maybeSingle();

      if (error) {
        console.error('withdrawal-settings update failed:', error);
        return response({ error: 'Could not update withdrawal settings' }, 500);
      }
      if (!settings) {
        return response({ error: 'Withdrawal settings row not found' }, 404);
      }

      return response({ withdrawalSettings: settings });
    }

    if (body.action === 'update-minimum-withdrawal') {
      const minimum = Number(body.minimumWithdrawalTon);
      if (!Number.isFinite(minimum) || minimum <= 0 || minimum > 1000000) return response({ error: 'Minimum withdrawal must be greater than 0' }, 400);
      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;
      const { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({ minimum_withdrawal_ton: minimum, updated_at: new Date().toISOString(), updated_by: updatedBy })
        .eq('id', 1)
        .select('id, free_withdrawal_enabled, minimum_withdrawal_ton, updated_at, updated_by')
        .maybeSingle();
      if (error) { console.error('minimum withdrawal update failed:', error); return response({ error: 'Could not update minimum withdrawal' }, 500); }
      if (!settings) return response({ error: 'Withdrawal settings row not found' }, 404);
      return response({ withdrawalSettings: settings });
    }

    return response({ error: 'Unknown action' }, 400);
  } catch (error) {
    console.error('admin-withdrawal-action error:', error);
    return response({ error: 'Could not process withdrawal settings request' }, 500);
  }
});
