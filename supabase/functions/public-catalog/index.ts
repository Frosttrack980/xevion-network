import {
  corsPreflightResponse,
  createJsonResponder,
  createTtlCoalescer,
  getEnv,
  getServiceSupabaseClient,
  parsePublicCatalogRequest,
  PUBLIC_CATALOG_SELECT_FIELDS,
  verifyTelegramInitDataHmacDetailed,
} from '../_shared/config.ts';

const CATALOG_CACHE_TTL_MS = 20_000;
const catalogCache = createTtlCoalescer<Record<string, unknown>>(CATALOG_CACHE_TTL_MS, 100);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'POST, OPTIONS');
  const response = createJsonResponder(req, 'POST, OPTIONS');
  if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => null);
    const parsed = parsePublicCatalogRequest(body);
    if (!parsed.ok) {
      return response({ error: parsed.error }, 400);
    }

    const botToken = getEnv('TELEGRAM_BOT_TOKEN');
    const supabaseUrl = getEnv('SUPABASE_URL');
    const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!botToken || !supabaseUrl || !serviceKey) {
      console.error('public-catalog configuration incomplete');
      return response({ error: 'Catalog service unavailable' }, 500);
    }

    const verification = await verifyTelegramInitDataHmacDetailed(parsed.initData, botToken);
    if (!verification.ok) {
      return response({ error: 'Telegram identity could not be verified' }, 401);
    }

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);
    const selectFields = PUBLIC_CATALOG_SELECT_FIELDS[parsed.resource];
    const cacheKey = parsed.planId ? `${parsed.resource}:${parsed.planId}` : parsed.resource;

    const payload = await catalogCache.run(cacheKey, async () => {
      if (parsed.resource === 'investment_plans') {
        const legacyPlanSelect = 'id, name, description, mining_rate, price, daily_roi, duration_days, is_active, sort_order, created_at';
        if (parsed.planId) {
          let { data, error } = await supabase
            .from('investment_plans')
            .select(selectFields)
            .eq('id', parsed.planId)
            .maybeSingle();
          if (error?.code === '42703') {
            const fallback = await supabase
              .from('investment_plans')
              .select(legacyPlanSelect)
              .eq('id', parsed.planId)
              .maybeSingle();
            data = fallback.data ? { ...fallback.data, icon: null } : null;
            error = fallback.error;
          }
          if (error) {
            throw new Error(`Could not load mining plan details.:${error.code ?? 'unknown'}`);
          }
          return { resource: parsed.resource, plan: data ?? null };
        }

        let { data, error } = await supabase
          .from('investment_plans')
          .select(selectFields)
          .eq('is_active', true)
          .order('sort_order', { ascending: true });
        if (error?.code === '42703') {
          const fallback = await supabase
            .from('investment_plans')
            .select(legacyPlanSelect)
            .eq('is_active', true)
            .order('sort_order', { ascending: true });
          data = (fallback.data ?? []).map((row) => ({ ...row, icon: null }));
          error = fallback.error;
        }
        if (error) {
          throw new Error(`Could not load mining plans.:${error.code ?? 'unknown'}`);
        }
        return { resource: parsed.resource, items: data ?? [] };
      }

      if (parsed.resource === 'tasks') {
        const { data, error } = await supabase
          .from('tasks')
          .select(selectFields)
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true });
        if (error) {
          throw new Error(`Could not load tasks.:${error.code ?? 'unknown'}`);
        }
        return { resource: parsed.resource, items: data ?? [] };
      }

      if (parsed.resource === 'spin_prizes') {
        const { data, error } = await supabase
          .from('spin_prizes')
          .select(selectFields)
          .eq('is_active', true)
          .order('prize_order', { ascending: true });
        if (error) {
          throw new Error(`Could not load spin prizes.:${error.code ?? 'unknown'}`);
        }
        return { resource: parsed.resource, items: data ?? [] };
      }

      if (parsed.resource === 'deposit_settings') {
        const { data, error } = await supabase
          .from('deposit_settings')
          .select(selectFields)
          .eq('id', 1)
          .maybeSingle();
        if (error) {
          throw new Error(`Could not load deposit settings.:${error.code ?? 'unknown'}`);
        }
        return { resource: parsed.resource, item: data ?? null };
      }

      if (parsed.resource === 'withdrawal_settings') {
        const { data, error } = await supabase
          .from('withdrawal_settings')
          .select(selectFields)
          .eq('id', 1)
          .maybeSingle();
        if (error?.code === '42703') {
          const { data: prevFullData, error: prevFullError } = await supabase
            .from('withdrawal_settings')
            .select('id, minimum_withdrawal_ton, free_withdrawal_enabled, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks')
            .eq('id', 1)
            .maybeSingle();
          if (!prevFullError) {
            return {
              resource: parsed.resource,
              item: prevFullData
                ? { ...prevFullData, task_upgrade_requirement_enabled: false }
                : null,
            };
          }
          const { data: midData, error: midError } = await supabase
            .from('withdrawal_settings')
            .select('id, minimum_withdrawal_ton, free_withdrawal_enabled, show_next_plan_upgrade_requirement')
            .eq('id', 1)
            .maybeSingle();
          if (!midError) {
            return {
              resource: parsed.resource,
              item: midData
                ? {
                    ...midData,
                    task_completion_requirement_enabled: false,
                    minimum_completed_tasks: 1,
                    task_upgrade_requirement_enabled: false,
                  }
                : null,
            };
          }
          const { data: fallbackData, error: fallbackError } = await supabase
            .from('withdrawal_settings')
            .select('id, minimum_withdrawal_ton, free_withdrawal_enabled')
            .eq('id', 1)
            .maybeSingle();
          if (fallbackError) {
            throw new Error(`Could not load withdrawal settings.:${fallbackError.code ?? 'unknown'}`);
          }
          return {
            resource: parsed.resource,
            item: fallbackData
              ? {
                  ...fallbackData,
                  show_next_plan_upgrade_requirement: false,
                  task_completion_requirement_enabled: false,
                  minimum_completed_tasks: 1,
                  task_upgrade_requirement_enabled: false,
                }
              : null,
          };
        }
        if (error) {
          throw new Error(`Could not load withdrawal settings.:${error.code ?? 'unknown'}`);
        }
        return { resource: parsed.resource, item: data ?? null };
      }

      if (parsed.resource === 'referral_settings') {
        const { data, error } = await supabase
          .from('referral_settings')
          .select(selectFields)
          .eq('id', 1)
          .maybeSingle();
        if (error?.code === '42P01' || error?.code === '42703') {
          return {
            resource: parsed.resource,
            item: { id: 1, wallet_connection_required: false },
          };
        }
        if (error) {
          throw new Error(`Could not load referral settings.:${error.code ?? 'unknown'}`);
        }
        return {
          resource: parsed.resource,
          item: data ?? { id: 1, wallet_connection_required: false },
        };
      }

      const { data, error } = await supabase
        .from('swap_settings')
        .select(selectFields)
        .eq('id', 1)
        .maybeSingle();
      if (error) {
        throw new Error(`Could not load swap settings.:${error.code ?? 'unknown'}`);
      }
      return { resource: parsed.resource, item: data ?? null };
    }, (
      parsed.resource === 'investment_plans'
      || parsed.resource === 'swap_settings'
      || parsed.resource === 'withdrawal_settings'
      || parsed.resource === 'referral_settings'
    ));

    return response(
      payload,
      200,
      parsed.resource === 'investment_plans'
      || parsed.resource === 'swap_settings'
      || parsed.resource === 'withdrawal_settings'
      || parsed.resource === 'referral_settings'
        ? { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' }
        : undefined,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    const userMessage = message.includes('.:') ? `${message.split('.:')[0]}.` : 'Catalog service unavailable';
    console.error('public-catalog error:', message);
    return response({ error: userMessage }, 500);
  }
});
