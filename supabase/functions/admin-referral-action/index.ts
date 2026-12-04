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
      updatedBy?: unknown;
    } | null;

    if (!body || typeof body.action !== 'string') {
      return response({ error: 'Action is required' }, 400);
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    if (body.action === 'update-wallet-connection-requirement') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;
      const now = new Date().toISOString();

      const { data: settings, error } = await supabase
        .from('referral_settings')
        .upsert({
          id: 1,
          wallet_connection_required: body.enabled,
          updated_at: now,
          updated_by: updatedBy,
        }, { onConflict: 'id' })
        .select('id, wallet_connection_required, updated_at, updated_by')
        .maybeSingle();

      if (error?.code === '42P01' || error?.code === '42703') {
        return response({
          error: 'Database migration for Referral Wallet Connection Requirement is pending. Apply pending migrations and try again.',
        }, 409);
      }
      if (error) {
        console.error('referral-settings update failed:', error);
        return response({ error: 'Could not update referral settings' }, 500);
      }
      if (!settings) {
        return response({ error: 'Referral settings row not found' }, 404);
      }

      return response({ referralSettings: settings });
    }

    return response({ error: 'Unknown action' }, 400);
  } catch (error) {
    console.error('admin-referral-action error:', error);
    return response({ error: 'Could not process referral settings request' }, 500);
  }
});
