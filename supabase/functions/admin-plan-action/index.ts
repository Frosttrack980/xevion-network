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

    const { data: existingPlan, error: lookupError } = await supabase
      .from('investment_plans')
      .select('id')
      .eq('id', body.planId)
      .maybeSingle();

    if (lookupError) {
      console.error('Mining plan lookup failed:', lookupError);
      return response({ error: 'Could not update mining plan' }, 500);
    }
    if (!existingPlan) {
      return response({ error: 'Mining plan not found' }, 404);
    }

    const { data: updatedPlan, error: updateError } = await supabase
      .from('investment_plans')
      .update(validated.updates)
      .eq('id', body.planId)
      .select('*')
      .maybeSingle();

    if (updateError?.code === '42703' && validated.updates.icon !== undefined) {
      return response({
        error: 'Database schema is missing the icon column on investment_plans. Apply the latest migration first.',
      }, 400);
    }

    if (updateError) {
      console.error('Mining plan update failed:', updateError);
      return response({ error: 'Could not update mining plan' }, 500);
    }

    if (!updatedPlan) {
      return response({ error: 'Mining plan not found' }, 404);
    }

    return response({ plan: updatedPlan });
  } catch (error) {
    console.error('admin-plan-action error:', error);
    return response({ error: 'Could not update mining plan' }, 500);
  }
});
