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
      minimumCompletedTasks?: unknown;
      minimumWithdrawalTon?: unknown;
      updatedBy?: unknown;
    } | null;

    if (!body || typeof body.action !== 'string') {
      return response({ error: 'Action is required' }, 400);
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    const SELECT_FIELDS_FULL = 'id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks, task_upgrade_requirement_enabled, minimum_withdrawal_ton, updated_at, updated_by';
    const SELECT_FIELDS_PREV_FULL = 'id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks, minimum_withdrawal_ton, updated_at, updated_by';
    const SELECT_FIELDS_MID = 'id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, minimum_withdrawal_ton, updated_at, updated_by';
    const SELECT_FIELDS_BASE = 'id, free_withdrawal_enabled, minimum_withdrawal_ton, updated_at, updated_by';

    const updateWithSchemaFallback = async (patch: Record<string, unknown>) => {
      const fullRes = await supabase
        .from('withdrawal_settings')
        .update(patch)
        .eq('id', 1)
        .select(SELECT_FIELDS_FULL)
        .maybeSingle();
      if (fullRes.error?.code !== '42703') {
        return { data: fullRes.data, error: fullRes.error };
      }

      const prevFullRes = await supabase
        .from('withdrawal_settings')
        .update(patch)
        .eq('id', 1)
        .select(SELECT_FIELDS_PREV_FULL)
        .maybeSingle();
      if (prevFullRes.error?.code !== '42703') {
        return {
          data: prevFullRes.data
            ? { ...prevFullRes.data, task_upgrade_requirement_enabled: false }
            : null,
          error: prevFullRes.error,
        };
      }

      const midRes = await supabase
        .from('withdrawal_settings')
        .update(patch)
        .eq('id', 1)
        .select(SELECT_FIELDS_MID)
        .maybeSingle();
      if (midRes.error?.code !== '42703') {
        return {
          data: midRes.data
            ? {
                ...midRes.data,
                task_completion_requirement_enabled: false,
                minimum_completed_tasks: 1,
                task_upgrade_requirement_enabled: false,
              }
            : null,
          error: midRes.error,
        };
      }

      const baseRes = await supabase
        .from('withdrawal_settings')
        .update(patch)
        .eq('id', 1)
        .select(SELECT_FIELDS_BASE)
        .maybeSingle();
      return {
        data: baseRes.data
          ? {
              ...baseRes.data,
              show_next_plan_upgrade_requirement: false,
              task_completion_requirement_enabled: false,
              minimum_completed_tasks: 1,
              task_upgrade_requirement_enabled: false,
            }
          : null,
        error: baseRes.error,
      };
    };

    if (body.action === 'update-free-withdrawal') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;
      const { data: settings, error } = await updateWithSchemaFallback({
        free_withdrawal_enabled: body.enabled,
        updated_at: new Date().toISOString(),
        updated_by: updatedBy,
      });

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

      let { data: settings, error } = await supabase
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
        const prevFullRes = await supabase
          .from('withdrawal_settings')
          .update({
            show_next_plan_upgrade_requirement: body.enabled,
            updated_at: new Date().toISOString(),
            updated_by: updatedBy,
          })
          .eq('id', 1)
          .select(SELECT_FIELDS_PREV_FULL)
          .maybeSingle();
        if (!prevFullRes.error) {
          settings = prevFullRes.data
            ? { ...prevFullRes.data, task_upgrade_requirement_enabled: false }
            : null;
          error = null;
        } else if (prevFullRes.error.code === '42703') {
          const midRes = await supabase
            .from('withdrawal_settings')
            .update({
              show_next_plan_upgrade_requirement: body.enabled,
              updated_at: new Date().toISOString(),
              updated_by: updatedBy,
            })
            .eq('id', 1)
            .select(SELECT_FIELDS_MID)
            .maybeSingle();
          if (!midRes.error) {
            settings = midRes.data
              ? {
                  ...midRes.data,
                  task_completion_requirement_enabled: false,
                  minimum_completed_tasks: 1,
                  task_upgrade_requirement_enabled: false,
                }
              : null;
            error = null;
          } else if (midRes.error.code === '42703') {
            return response({
              error: 'Database migration for Show Next Plan Upgrade Requirement is pending. Apply pending migrations and try again.',
            }, 409);
          } else {
            error = midRes.error;
          }
        } else {
          error = prevFullRes.error;
        }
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

    if (body.action === 'update-task-completion-requirement') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }
      const minimumCompletedTasks = Number(body.minimumCompletedTasks);
      if (!Number.isInteger(minimumCompletedTasks) || minimumCompletedTasks < 1 || minimumCompletedTasks > 10000) {
        return response({ error: 'Minimum completed tasks must be a whole number between 1 and 10,000.' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;

      let { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({
          task_completion_requirement_enabled: body.enabled,
          minimum_completed_tasks: minimumCompletedTasks,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select(SELECT_FIELDS_FULL)
        .maybeSingle();

      if (error?.code === '42703') {
        const prevFullRes = await supabase
          .from('withdrawal_settings')
          .update({
            task_completion_requirement_enabled: body.enabled,
            minimum_completed_tasks: minimumCompletedTasks,
            updated_at: new Date().toISOString(),
            updated_by: updatedBy,
          })
          .eq('id', 1)
          .select(SELECT_FIELDS_PREV_FULL)
          .maybeSingle();
        if (!prevFullRes.error) {
          settings = prevFullRes.data
            ? { ...prevFullRes.data, task_upgrade_requirement_enabled: false }
            : null;
          error = null;
        } else if (prevFullRes.error.code === '42703') {
          return response({
            error: 'Database migration for Task Completion Requirement is pending. Apply pending migrations and try again.',
          }, 409);
        } else {
          error = prevFullRes.error;
        }
      }
      if (error) {
        console.error('task-completion-requirement update failed:', error);
        return response({ error: 'Could not update task completion requirement setting' }, 500);
      }
      if (!settings) {
        return response({ error: 'Withdrawal settings row not found' }, 404);
      }

      return response({ withdrawalSettings: settings });
    }

    if (body.action === 'update-task-upgrade-requirement') {
      if (typeof body.enabled !== 'boolean') {
        return response({ error: 'Enabled must be true or false' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;

      const { data: settings, error } = await supabase
        .from('withdrawal_settings')
        .update({
          task_upgrade_requirement_enabled: body.enabled,
          updated_at: new Date().toISOString(),
          updated_by: updatedBy,
        })
        .eq('id', 1)
        .select(SELECT_FIELDS_FULL)
        .maybeSingle();

      if (error?.code === '42703') {
        return response({
          error: 'Database migration for Task Upgrade Requirement is pending. Apply pending migrations and try again.',
        }, 409);
      }
      if (error) {
        console.error('task-upgrade-requirement update failed:', error);
        return response({ error: 'Could not update task upgrade requirement setting' }, 500);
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
      const { data: settings, error } = await updateWithSchemaFallback({
        minimum_withdrawal_ton: minimum,
        updated_at: new Date().toISOString(),
        updated_by: updatedBy,
      });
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
