import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  getEnv,
  parsePublicCatalogRequest,
  PUBLIC_CATALOG_SELECT_FIELDS,
  verifyTelegramInitDataHmacDetailed,
} from '../_shared/config.ts';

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

    const supabase = createClient(supabaseUrl, serviceKey);
    const selectFields = PUBLIC_CATALOG_SELECT_FIELDS[parsed.resource];

    if (parsed.resource === 'investment_plans') {
      if (parsed.planId) {
        const { data, error } = await supabase
          .from('investment_plans')
          .select(selectFields)
          .eq('id', parsed.planId)
          .maybeSingle();
        if (error) {
          console.error('public-catalog query failed', parsed.resource, error.code ?? 'unknown');
          return response({ error: 'Could not load mining plan details.' }, 500);
        }
        return response({ resource: parsed.resource, plan: data ?? null });
      }

      const { data, error } = await supabase
        .from('investment_plans')
        .select(selectFields)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) {
        console.error('public-catalog query failed', parsed.resource, error.code ?? 'unknown');
        return response({ error: 'Could not load mining plans.' }, 500);
      }
      return response({ resource: parsed.resource, items: data ?? [] });
    }

    if (parsed.resource === 'tasks') {
      const { data, error } = await supabase
        .from('tasks')
        .select(selectFields)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) {
        console.error('public-catalog query failed', parsed.resource, error.code ?? 'unknown');
        return response({ error: 'Could not load tasks.' }, 500);
      }
      return response({ resource: parsed.resource, items: data ?? [] });
    }

    if (parsed.resource === 'spin_prizes') {
      const { data, error } = await supabase
        .from('spin_prizes')
        .select(selectFields)
        .eq('is_active', true)
        .order('prize_order', { ascending: true });
      if (error) {
        console.error('public-catalog query failed', parsed.resource, error.code ?? 'unknown');
        return response({ error: 'Could not load spin prizes.' }, 500);
      }
      return response({ resource: parsed.resource, items: data ?? [] });
    }

    if (parsed.resource === 'deposit_settings') {
      const { data, error } = await supabase
        .from('deposit_settings')
        .select(selectFields)
        .eq('id', 1)
        .maybeSingle();
      if (error) {
        console.error('public-catalog query failed', parsed.resource, error.code ?? 'unknown');
        return response({ error: 'Could not load deposit settings.' }, 500);
      }
      return response({ resource: parsed.resource, item: data ?? null });
    }

    const { data, error } = await supabase
      .from('swap_settings')
      .select(selectFields)
      .eq('id', 1)
      .maybeSingle();
    if (error) {
      console.error('public-catalog query failed', parsed.resource, error.code ?? 'unknown');
      return response({ error: 'Could not load swap settings.' }, 500);
    }
    return response({ resource: parsed.resource, item: data ?? null });
  } catch (err) {
    console.error('public-catalog error:', err instanceof Error ? err.message : 'unknown');
    return response({ error: 'Catalog service unavailable' }, 500);
  }
});
