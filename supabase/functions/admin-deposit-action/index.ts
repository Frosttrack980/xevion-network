import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  isAdminAuthorized,
  validateMainnetTonAddress,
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
      tonReceivingAddress?: unknown;
      updatedBy?: unknown;
    } | null;

    if (!body || typeof body.action !== 'string') {
      return response({ error: 'Action is required' }, 400);
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    if (body.action === 'update-settings') {
      const validation = validateMainnetTonAddress(body.tonReceivingAddress);
      if (!validation.valid) {
        return response({ error: validation.error }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;
      const newAddress = validation.normalized;

      const { data: currentSettings } = await supabase
        .from('deposit_settings')
        .select('ton_receiving_address')
        .eq('id', 1)
        .maybeSingle();

      const oldAddress = currentSettings?.ton_receiving_address ?? null;

      const { data: settings, error } = await supabase
        .from('deposit_settings')
        .update({
          ton_receiving_address: newAddress,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select('id, ton_receiving_address, updated_at, updated_by')
        .maybeSingle();

      if (error) {
        console.error('deposit-settings update failed:', error);
        return response({ error: 'Could not update deposit settings' }, 500);
      }
      if (!settings) {
        return response({ error: 'Deposit settings row not found' }, 404);
      }

      if (oldAddress !== newAddress) {
        const { error: auditError } = await supabase
          .from('deposit_address_audit_log')
          .insert({
            old_address: oldAddress,
            new_address: newAddress,
            updated_by: updatedBy,
          });
        if (auditError) {
          console.error('audit log insert failed:', auditError);
        }
      }

      return response({ depositSettings: settings });
    }

    if (body.action === 'validate-address') {
      const validation = validateMainnetTonAddress(body.tonReceivingAddress);
      if (!validation.valid) {
        return response({ valid: false, error: validation.error }, 200);
      }
      return response({
        valid: true,
        details: validation.details,
      });
    }

    if (body.action === 'get-settings') {
      const { data: settings, error } = await supabase
        .from('deposit_settings')
        .select('id, ton_receiving_address, updated_at, updated_by')
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        return response({ error: 'Could not load deposit settings' }, 500);
      }

      return response({ depositSettings: settings ?? null });
    }

    return response({ error: 'Unknown action' }, 400);
  } catch (error) {
    console.error('admin-deposit-action error:', error);
    return response({ error: 'Could not process deposit settings request' }, 500);
  }
});

