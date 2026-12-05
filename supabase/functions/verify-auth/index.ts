// Edge function to verify Telegram WebApp initData
// This validates the HMAC signature using the bot token stored as a secret.
// The bot token is NEVER exposed to the frontend. After successful verification
// it also looks up the caller's profile row (by tg_id) using the service role
// and returns it, so the frontend never needs direct anon SELECT on profiles.

import {
  corsPreflightResponse,
  createJsonResponder,
  getAppUrl,
  getEnv,
  getServiceSupabaseClient,
  isUtcAliasTimeZone,
  isValidTelegramBotTokenFormat,
  normalizeClientTimeZone,
  resolveEffectiveBonusSpinTimeZone,
  scheduleBackgroundTask,
  syncBonusSpinTelegramMessagesForProfile,
  verifyTelegramInitDataHmacDetailed,
} from "../_shared/config.ts";

function cleanBotUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/^@+/, "");
  return /^[A-Za-z0-9_]{3,64}$/.test(trimmed) ? trimmed : null;
}

async function inspectConfiguredBot(
  botToken: string,
): Promise<{ status: "ok"; username: string | null } | { status: "invalid_token" } | { status: "unreachable" }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
        method: "GET",
        signal: controller.signal,
      });
      const payload = await res.json().catch(() => null) as { ok?: boolean; result?: { username?: unknown } } | null;
      if (res.status === 401 || res.status === 404 || payload?.ok === false) {
        return { status: "invalid_token" };
      }
      if (!res.ok || !payload?.ok) {
        return { status: "unreachable" };
      }
      return {
        status: "ok",
        username: cleanBotUsername(payload.result?.username),
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return { status: "unreachable" };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return corsPreflightResponse(req, "POST, OPTIONS");
  }
  const response = createJsonResponder(req, "POST, OPTIONS");
  if (req.method !== "POST") {
    return response({ valid: false, error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json().catch(() => null) as {
      initData?: unknown;
      referralCode?: unknown;
      expectedBotUsername?: unknown;
      timezone?: unknown;
    } | null;
    const initData = body?.initData;

    if (typeof initData !== "string" || !initData) {
      return response({ valid: false, reason: "missing_init_data", error: "Missing initData" }, 400);
    }

    const botToken = getEnv("TELEGRAM_BOT_TOKEN");
    if (!botToken) {
      console.error("verify-auth configuration error: TELEGRAM_BOT_TOKEN missing or placeholder");
      return response({
        valid: false,
        reason: "missing_bot_token",
        error: "Server TELEGRAM_BOT_TOKEN secret is missing or not configured.",
      }, 500);
    }

    if (!isValidTelegramBotTokenFormat(botToken)) {
      console.error("verify-auth configuration error: TELEGRAM_BOT_TOKEN invalid format");
      return response({
        valid: false,
        reason: "invalid_bot_token_format",
        error: "Server TELEGRAM_BOT_TOKEN secret has an invalid format (check for extra quotes or wrong value).",
      }, 500);
    }

    const supabaseUrl = getEnv("SUPABASE_URL");
    const serviceRoleKey = getEnv("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("verify-auth configuration error: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing");
      return response({
        valid: false,
        reason: "missing_supabase_config",
        error: "Server database configuration is incomplete.",
      }, 500);
    }

    const verification = await verifyTelegramInitDataHmacDetailed(initData, botToken);
    const authDateValid = verification.ok || (
      verification.reason !== "missing_auth_date" &&
      verification.reason !== "expired_or_skewed_auth_date"
    );

    if (!verification.ok) {
      const params = new URLSearchParams(initData);
      const paramKeys = Array.from(params.keys()).sort();
      const expectedBot = cleanBotUsername(body?.expectedBotUsername) ?? cleanBotUsername(getEnv("TELEGRAM_BOT_USERNAME"));

      let diagnosticReason: string = verification.reason;
      let errorMessage = "Telegram session verification failed. Please reopen AUREVIX.";

      if (verification.reason === "missing_hash") {
        errorMessage = "Missing hash in initData";
      } else if (verification.reason === "missing_auth_date" || verification.reason === "expired_or_skewed_auth_date") {
        errorMessage = "Telegram session expired or device clock is out of sync. Please reopen AUREVIX.";
      } else if (verification.reason === "missing_user" || verification.reason === "invalid_user_payload") {
        errorMessage = "Telegram launch data did not include valid user information. Please reopen AUREVIX.";
      } else if (verification.reason === "hmac_mismatch") {
        const botCheck = await inspectConfiguredBot(botToken);
        if (botCheck.status === "invalid_token") {
          diagnosticReason = "invalid_bot_token";
          errorMessage = "Telegram verification failed: server TELEGRAM_BOT_TOKEN is invalid or revoked.";
        } else if (botCheck.status === "ok" && botCheck.username && expectedBot && botCheck.username.toLowerCase() !== expectedBot.toLowerCase()) {
          diagnosticReason = "bot_token_mismatch";
          errorMessage = `Telegram verification failed: server TELEGRAM_BOT_TOKEN belongs to @${botCheck.username}, not @${expectedBot}.`;
        } else if (botCheck.status === "ok" && botCheck.username) {
          errorMessage = `Telegram session signature mismatch for @${botCheck.username}. Please reopen AUREVIX.`;
        }
      }

      console.warn("verify-auth rejected session", {
        reason: diagnosticReason,
        authDateValid,
        paramKeys,
        expectedBotConfigured: Boolean(expectedBot),
      });

      const status = verification.reason === "missing_hash" ? 400 : 200;
      return response({
        valid: false,
        user: null,
        auth_date_valid: authDateValid,
        profile: null,
        reason: diagnosticReason,
        error: errorMessage,
      }, status);
    }

    const user = verification.user;
    const referralCode = typeof body?.referralCode === "string" && body.referralCode.trim()
      ? body.referralCode.trim()
      : null;
    const clientTimeZone = normalizeClientTimeZone(body?.timezone);

    let profile: unknown | null = null;
    if (Number.isSafeInteger(user.id)) {
      profile = await fetchProfile(supabaseUrl, serviceRoleKey, user.id);
      if (!profile) {
        profile = await createProfile(supabaseUrl, serviceRoleKey, user, referralCode, clientTimeZone);
      } else {
        if (referralCode && !(profile as { referred_by?: string | null }).referred_by) {
          await applyReferral(supabaseUrl, serviceRoleKey, (profile as { id: string }).id, referralCode, user.id);
          profile = await fetchProfile(supabaseUrl, serviceRoleKey, user.id);
        }
        if (profile && clientTimeZone) {
          profile = await syncProfileTimeZone(supabaseUrl, serviceRoleKey, profile as Record<string, unknown>, clientTimeZone);
        }
      }
    }

    if (!profile) {
      console.error("verify-auth profile initialization returned null", {
        tgId: user.id,
      });
      return response({
        valid: true,
        user,
        auth_date_valid: true,
        profile: null,
        reason: "profile_init_failed",
        error: "Could not initialize your AUREVIX profile. Please try again.",
      }, 200);
    }

    let miningRate: number | null = null;
    if (profile && typeof profile === "object") {
      const p = profile as { id?: unknown; tg_id?: unknown; timezone?: unknown; plan_id?: unknown };
      const planId = p.plan_id;
      miningRate = await fetchPlanMiningRate(
        supabaseUrl,
        serviceRoleKey,
        typeof planId === "string" && planId.trim() ? planId.trim() : null,
      );
      if (typeof p.id === "string" && typeof p.tg_id === "number" && Number.isSafeInteger(p.tg_id) && p.tg_id > 0) {
        const effectiveTz = resolveEffectiveBonusSpinTimeZone(p.timezone ?? clientTimeZone ?? null);
        scheduleBackgroundTask(
          syncBonusSpinTelegramMessagesForProfile({
            supabase: getServiceSupabaseClient(supabaseUrl, serviceRoleKey),
            botToken: Deno.env.get("TELEGRAM_BOT_TOKEN"),
            appUrl: getAppUrl(),
            profileId: p.id,
            tgId: p.tg_id,
            targetTimeZone: effectiveTz,
          }),
        );
      }
    }

    return response({
      valid: true,
      user,
      auth_date_valid: true,
      profile,
      miningRate,
    }, 200);
  } catch (err) {
    console.error("verify-auth error:", err instanceof Error ? err.message : "unknown error");
    return response({ valid: false, reason: "internal_error", error: "Verification failed" }, 500);
  }
});

async function fetchPlanMiningRate(
  supabaseUrl: string,
  serviceRoleKey: string,
  planId: string | null,
): Promise<number | null> {
  try {
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceRoleKey);
    if (planId) {
      const { data, error } = await supabase
        .from("investment_plans")
        .select("mining_rate")
        .eq("id", planId)
        .maybeSingle();
      if (!error && typeof data?.mining_rate === "number" && Number.isFinite(data.mining_rate)) {
        return data.mining_rate;
      }
    }
    const { data: freePlan, error: freeError } = await supabase
      .from("investment_plans")
      .select("mining_rate")
      .eq("sort_order", 0)
      .limit(1)
      .maybeSingle();
    if (!freeError && typeof freePlan?.mining_rate === "number" && Number.isFinite(freePlan.mining_rate)) {
      return freePlan.mining_rate;
    }
    return null;
  } catch {
    return null;
  }
}

// Look up the profile for a verified tg_id using the service role. Profiles
// SELECT is no longer granted to anon/authenticated, so the frontend cannot
// do this itself; verify-auth returns the row after identity verification.
async function fetchProfile(supabaseUrl: string, serviceRoleKey: string, tgId: number): Promise<unknown | null> {
  try {
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceRoleKey);
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("tg_id", tgId)
      .maybeSingle();
    if (error) {
      console.error("verify-auth fetchProfile error:", error.code ?? error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.error("verify-auth fetchProfile exception:", err instanceof Error ? err.message : "unknown error");
    return null;
  }
}

async function syncProfileTimeZone(
  supabaseUrl: string,
  serviceRoleKey: string,
  profile: Record<string, unknown>,
  clientTimeZone: string,
): Promise<Record<string, unknown>> {
  if (
    !("timezone" in profile) ||
    profile.timezone === clientTimeZone ||
    typeof profile.id !== "string" ||
    (isUtcAliasTimeZone(clientTimeZone) && typeof profile.timezone === "string" && profile.timezone.trim() !== "" && !isUtcAliasTimeZone(profile.timezone))
  ) {
    return profile;
  }
  try {
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceRoleKey);
    const { error } = await supabase
      .from("profiles")
      .update({ timezone: clientTimeZone })
      .eq("id", profile.id);
    if (error) {
      if (error.code !== "42703") {
        console.error("verify-auth syncProfileTimeZone error:", error.code ?? error.message);
      }
      return profile;
    }
    return { ...profile, timezone: clientTimeZone };
  } catch (err) {
    console.error("verify-auth syncProfileTimeZone exception:", err instanceof Error ? err.message : "unknown error");
    return profile;
  }
}

// Create the profile server-side using the service role. Profiles INSERT is
// no longer granted to anon/authenticated, so the frontend cannot do this
// itself; verify-auth creates the row after identity verification and returns it.
async function createProfile(
  supabaseUrl: string,
  serviceRoleKey: string,
  user: { id: number; username?: string | null; first_name?: string | null; last_name?: string | null; photo_url?: string | null },
  referralCode: string | null,
  clientTimeZone: string | null,
): Promise<unknown | null> {
  try {
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceRoleKey);
    const baseInsert = {
      tg_id: user.id,
      username: user.username ?? null,
      first_name: user.first_name ?? null,
      last_name: user.last_name ?? null,
      photo_url: user.photo_url ?? null,
      referral_code: String(user.id),
    };
    let insertResult = await supabase
      .from("profiles")
      .insert(clientTimeZone ? { ...baseInsert, timezone: clientTimeZone } : baseInsert)
      .select("*")
      .maybeSingle();
    if (insertResult.error?.code === "42703" && clientTimeZone) {
      insertResult = await supabase
        .from("profiles")
        .insert(baseInsert)
        .select("*")
        .maybeSingle();
    }
    const { data, error } = insertResult;
    if (error) {
      if (error.code === "23505") {
        const existing = await fetchProfile(supabaseUrl, serviceRoleKey, user.id);
        if (existing) {
          let resolvedExisting = existing;
          if (referralCode && !(existing as { referred_by?: string | null }).referred_by) {
            await applyReferral(supabaseUrl, serviceRoleKey, (existing as { id: string }).id, referralCode, user.id);
            resolvedExisting = (await fetchProfile(supabaseUrl, serviceRoleKey, user.id)) ?? existing;
          }
          if (clientTimeZone) {
            resolvedExisting = await syncProfileTimeZone(
              supabaseUrl,
              serviceRoleKey,
              resolvedExisting as Record<string, unknown>,
              clientTimeZone,
            );
          }
          return resolvedExisting;
        }
      }
      console.error("verify-auth createProfile error:", error.code ?? error.message);
      return null;
    }
    if (referralCode && data) {
      await applyReferral(supabaseUrl, serviceRoleKey, (data as { id: string }).id, referralCode, user.id);
      const { data: updated } = await supabase.from("profiles").select("*").eq("id", (data as { id: string }).id).maybeSingle();
      if (updated) {
        return clientTimeZone
          ? await syncProfileTimeZone(supabaseUrl, serviceRoleKey, updated as Record<string, unknown>, clientTimeZone)
          : updated;
      }
    }
    return data;
  } catch (err) {
    console.error("verify-auth createProfile exception:", err instanceof Error ? err.message : "unknown error");
    return null;
  }
}

async function applyReferral(
  supabaseUrl: string,
  serviceRoleKey: string,
  profileId: string,
  referralCode: string,
  tgId: number,
): Promise<void> {
  try {
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceRoleKey);
    const { error } = await supabase.rpc("apply_referral", {
      p_new_profile_id: profileId,
      p_referral_code: referralCode,
      p_tg_id: tgId,
    });
    if (error) console.error("verify-auth applyReferral error:", error.code ?? error.message);
  } catch (err) {
    console.error("verify-auth applyReferral exception:", err instanceof Error ? err.message : "unknown error");
  }
}
