// Edge function to verify Telegram WebApp initData
// This validates the HMAC signature using the bot token stored as a secret.
// The bot token is NEVER exposed to the frontend. After successful verification
// it also looks up the caller's profile row (by tg_id) using the service role
// and returns it, so the frontend never needs direct anon SELECT on profiles.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  corsPreflightResponse,
  createJsonResponder,
  getEnv,
  isTelegramAuthDateValid,
  verifyTelegramInitDataHmac,
} from "../_shared/config.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return corsPreflightResponse(req, "POST, OPTIONS");
  }
  const response = createJsonResponder(req, "POST, OPTIONS");
  if (req.method !== "POST") {
    return response({ valid: false, error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json().catch(() => null) as { initData?: unknown; referralCode?: unknown } | null;
    const initData = body?.initData;

    if (typeof initData !== "string" || !initData) {
      return response({ valid: false, error: "Missing initData" }, 400);
    }

    const botToken = getEnv("TELEGRAM_BOT_TOKEN");
    if (!botToken) {
      return response({ valid: false, error: "Bot token not configured" }, 500);
    }

    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash) {
      return response({ valid: false, error: "Missing hash in initData" }, 400);
    }

    const authDateRaw = params.get("auth_date");
    const authDate = authDateRaw ? Number.parseInt(authDateRaw, 10) : Number.NaN;
    const authDateValid = isTelegramAuthDateValid(authDate);

    const user = await verifyTelegramInitDataHmac(initData, botToken);
    const isValid = Boolean(user) && authDateValid;

    const referralCode = typeof body?.referralCode === "string" && body.referralCode.trim()
      ? body.referralCode.trim()
      : null;

    let profile: unknown | null = null;
    if (isValid && user && Number.isSafeInteger(user.id)) {
      profile = await fetchProfile(user.id);
      if (!profile) {
        profile = await createProfile(user, referralCode);
      } else if (referralCode && !(profile as { referred_by?: string | null }).referred_by) {
        await applyReferral((profile as { id: string }).id, referralCode, user.id);
        profile = await fetchProfile(user.id);
      }
    }

    let errorMessage: string | undefined;
    if (!authDateValid) {
      errorMessage = "Telegram session expired or device clock is out of sync. Please reopen AUREVIX.";
    } else if (!isValid) {
      console.warn("verify-auth verification failed", {
        hasUserParam: Boolean(params.get("user")),
        authDateValid,
      });
      errorMessage = "Telegram session verification failed. Please reopen AUREVIX.";
    } else if (!profile) {
      errorMessage = "Could not initialize your AUREVIX profile. Please try again.";
    }

    return response({
      valid: isValid,
      user: isValid ? user : null,
      auth_date_valid: authDateValid,
      profile,
      ...(errorMessage ? { error: errorMessage } : {}),
    }, 200);
  } catch (err) {
    console.error("verify-auth error:", err);
    return response({ valid: false, error: "Verification failed" }, 500);
  }
});

// Look up the profile for a verified tg_id using the service role. Profiles
// SELECT is no longer granted to anon/authenticated, so the frontend cannot
// do this itself; verify-auth returns the row after identity verification.
async function fetchProfile(tgId: number): Promise<unknown | null> {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("tg_id", tgId)
      .maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

// Create the profile server-side using the service role. Profiles INSERT is
// no longer granted to anon/authenticated, so the frontend cannot do this
// itself; verify-auth creates the row after identity verification and returns it.
async function createProfile(user: { id: number; username?: string | null; first_name?: string | null; last_name?: string | null; photo_url?: string | null }, referralCode: string | null): Promise<unknown | null> {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data, error } = await supabase
      .from("profiles")
      .insert({
        tg_id: user.id,
        username: user.username ?? null,
        first_name: user.first_name ?? null,
        last_name: user.last_name ?? null,
        photo_url: user.photo_url ?? null,
        referral_code: String(user.id),
      })
      .select("*")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") {
        const existing = await fetchProfile(user.id);
        if (existing) {
          if (referralCode && !(existing as { referred_by?: string | null }).referred_by) {
            await applyReferral((existing as { id: string }).id, referralCode, user.id);
            return (await fetchProfile(user.id)) ?? existing;
          }
          return existing;
        }
      }
      console.error("verify-auth createProfile error:", error);
      return null;
    }
    if (referralCode && data) {
      await applyReferral((data as { id: string }).id, referralCode, user.id);
      const { data: updated } = await supabase.from("profiles").select("*").eq("id", (data as { id: string }).id).maybeSingle();
      if (updated) return updated;
    }
    return data;
  } catch (err) {
    console.error("verify-auth createProfile exception:", err);
    return null;
  }
}

async function applyReferral(profileId: string, referralCode: string, tgId: number): Promise<void> {
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { error } = await supabase.rpc("apply_referral", {
      p_new_profile_id: profileId,
      p_referral_code: referralCode,
      p_tg_id: tgId,
    });
    if (error) console.error("verify-auth applyReferral error:", error);
  } catch (err) {
    console.error("verify-auth applyReferral exception:", err);
  }
}
