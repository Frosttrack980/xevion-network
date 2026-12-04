import {
  corsPreflightResponse,
  createJsonResponder,
  getEnv,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isUuid,
  validateAdminPlanUpdatePayload,
} from '../_shared/config.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'POST, OPTIONS', 'X-Admin-Secret');
  }
  const response = createJsonResponder(req, 'POST, OPTIONS', 'X-Admin-Secret');

  try {
    if (!isAdminAuthorized(req)) {
      return response({ error: 'Unauthorized' }, 401);
    }

    if (req.method !== 'POST') {
      return response({ error: 'Method not allowed' }, 405);
    }

    const supabaseUrl = getEnv('SUPABASE_URL');
    const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response({ error: 'Invalid request body' }, 400);
    }

    if (!isUuid(body.planId)) {
      return response({ error: 'Valid mining plan id is required' }, 400);
    }

    const validated = validateAdminPlanUpdatePayload(body);
    if (!validated.ok) {
      return response({ error: validated.error }, 400);
    }

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    const updates = validated.updates;
    const { data: rpcData, error: rpcError } = await supabase.rpc('admin_update_mining_plan', {
      p_plan_id: body.planId,
      p_is_active: updates.is_active ?? null,
      p_name: updates.name ?? null,
      p_icon: updates.icon ?? null,
      p_price: updates.price ?? null,
      p_mining_rate: updates.mining_rate ?? null,
      p_daily_roi: updates.daily_roi ?? null,
    });

    if (rpcError?.code === '42703' && updates.icon !== undefined) {
      return response({
        error: 'Database schema is missing the icon column on investment_plans. Apply the latest migration first.',
      }, 400);
    }

    if (rpcError) {
      console.error('Mining plan update RPC failed:', rpcError);
      return response({ error: 'Could not update mining plan' }, 500);
    }

    const result = (rpcData ?? null) as { success?: boolean; error?: string; plan?: Record<string, unknown> } | null;
    if (result?.error) {
      if (result.error === 'PLAN_NOT_FOUND') {
        return response({ error: 'Mining plan not found' }, 404);
      }
      return response({ error: result.error }, 400);
    }

    if (!result?.plan) {
      return response({ error: 'Mining plan not found' }, 404);
    }

    return response({ plan: result.plan });
  } catch (error) {
    console.error('admin-plan-action error:', error);
    return response({ error: 'Could not update mining plan' }, 500);
  }
});
