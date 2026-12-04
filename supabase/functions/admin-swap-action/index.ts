import {
  corsPreflightResponse,
  createJsonResponder,
  getServiceSupabaseClient,
  isAdminAuthorized,
  validateSwapSettingsPayload,
} from '../_shared/config.ts';

const SWAP_SETTINGS_ADMIN_FIELDS = [
  'id',
  'swaps_enabled',
  'rate_mode',
  'avx_reference_price_usd',
  'mnx_to_ton_rate',
  'ton_to_mnx_rate',
  'fee_type',
  'swap_fee_mnx',
  'swap_fee_ton',
  'fee_percentage',
  'min_swap_amount',
  'max_swap_amount',
  'updated_at',
  'updated_by',
].join(', ');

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

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.action !== 'string') {
      return response({ error: 'Action is required' }, 400);
    }

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    if (body.action === 'get-settings') {
      const { data: settings, error } = await supabase
        .from('swap_settings')
        .select(SWAP_SETTINGS_ADMIN_FIELDS)
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        console.error('swap-settings load failed:', error);
        return response({ error: 'Could not load swap settings' }, 500);
      }
      return response({ swapSettings: settings ?? null });
    }

    if (body.action === 'update-settings') {
      const { data: currentSettings, error: loadError } = await supabase
        .from('swap_settings')
        .select(SWAP_SETTINGS_ADMIN_FIELDS)
        .eq('id', 1)
        .maybeSingle();

      if (loadError) {
        console.error('swap-settings pre-update read failed:', loadError);
        return response({ error: 'Could not load current swap settings' }, 500);
      }
      if (!currentSettings) {
        return response({ error: 'Swap settings row not found' }, 404);
      }

      const validation = validateSwapSettingsPayload(body, currentSettings);
      if (!validation.ok) {
        return response({ error: validation.error }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string'
        ? body.updatedBy.trim().slice(0, 120) || null
        : 'admin';

      const { data: updatedSettings, error: updateError } = await supabase
        .from('swap_settings')
        .update({
          ...validation.record,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select(SWAP_SETTINGS_ADMIN_FIELDS)
        .maybeSingle();

      if (updateError) {
        console.error('swap-settings update failed:', updateError);
        return response({ error: 'Could not update swap settings' }, 500);
      }
      if (!updatedSettings) {
        return response({ error: 'Swap settings row not found' }, 404);
      }

      const trackedKeys = [
        'swaps_enabled',
        'rate_mode',
        'avx_reference_price_usd',
        'mnx_to_ton_rate',
        'ton_to_mnx_rate',
        'fee_type',
        'swap_fee_mnx',
        'swap_fee_ton',
        'fee_percentage',
        'min_swap_amount',
        'max_swap_amount',
      ] as const;

      const changed = trackedKeys.some((key) => {
        const prevVal = currentSettings[key];
        const nextVal = updatedSettings[key];
        if (prevVal === null || nextVal === null) return prevVal !== nextVal;
        if (typeof prevVal === 'number' || typeof nextVal === 'number') {
          return Number(prevVal) !== Number(nextVal);
        }
        return prevVal !== nextVal;
      });

      if (changed) {
        const oldSnapshot = Object.fromEntries(trackedKeys.map((key) => [key, currentSettings[key]]));
        const newSnapshot = Object.fromEntries(trackedKeys.map((key) => [key, updatedSettings[key]]));
        const { error: auditError } = await supabase
          .from('swap_settings_audit_log')
          .insert({
            old_settings: oldSnapshot,
            new_settings: newSnapshot,
            updated_by: updatedBy,
          });
        if (auditError) {
          console.error('swap settings audit log insert failed:', auditError);
        }
      }

      return response({ swapSettings: updatedSettings });
    }

    return response({ error: 'Unknown action' }, 400);
  } catch (error) {
    console.error('admin-swap-action error:', error);
    return response({ error: 'Could not process swap settings request' }, 500);
  }
});
