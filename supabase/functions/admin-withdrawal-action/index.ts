import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  isAdminAuthorized,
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

    const SELECT_FIELDS_FULL = 'id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, minimum_withdrawal_ton, updated_at, updated_by';
    const SELECT_FIELDS_BASE = 'id, free_withdrawal_enabled, minimum_withdrawal_ton, updated_at, updated_by';

    if (body.action === 'update-free-withdrawal') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;

      let { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({
          free_withdrawal_enabled: body.enabled,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select(SELECT_FIELDS_FULL)
        .maybeSingle();

      if (error?.code === '42703') {
        const fallback = await supabase
          .from('withdrawal_settings')
          .update({
            free_withdrawal_enabled: body.enabled,
            updated_at: new Date().toISOString(),
            updated_by: updatedBy,
          })
          .eq('id', 1)
          .select(SELECT_FIELDS_BASE)
          .maybeSingle();
        settings = fallback.data ? { ...fallback.data, show_next_plan_upgrade_requirement: false } : null;
        error = fallback.error;
      }

      if (error) {
        console.error('withdrawal-settings update failed:', error);
        return response({ error: 'Could not update withdrawal settings' }, 500);
      }
      if (!settings) {
        return response({ error: 'Withdrawal settings row not found' }, 404);
      }

      return response({ withdrawalSettings: settings });
    }

    if (body.action === 'update-show-next-plan-upgrade-requirement') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;

      const { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({
          show_next_plan_upgrade_requirement: body.enabled,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select(SELECT_FIELDS_FULL)
        .maybeSingle();

      if (error?.code === '42703') {
        return response({
          error: 'Database migration for Show Next Plan Upgrade Requirement is pending. Apply pending migrations and try again.',
        }, 409);
      }
      if (error) {
        console.error('show-next-plan-upgrade-requirement update failed:', error);
        return response({ error: 'Could not update next plan upgrade requirement setting' }, 500);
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
      let { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({ minimum_withdrawal_ton: minimum, updated_at: new Date().toISOString(), updated_by: updatedBy })
        .eq('id', 1)
        .select(SELECT_FIELDS_FULL)
        .maybeSingle();
      if (error?.code === '42703') {
        const fallback = await supabase
          .from('withdrawal_settings')
          .update({ minimum_withdrawal_ton: minimum, updated_at: new Date().toISOString(), updated_by: updatedBy })
          .eq('id', 1)
          .select(SELECT_FIELDS_BASE)
          .maybeSingle();
        settings = fallback.data ? { ...fallback.data, show_next_plan_upgrade_requirement: false } : null;
        error = fallback.error;
      }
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
