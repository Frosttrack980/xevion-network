// Edge function to verify Telegram WebApp initData
// This validates the HMAC signature using the bot token stored as a secret.
// The bot token is NEVER exposed to the frontend. After successful verification
// it also looks up the caller's profile row (by tg_id) using the service role
// and returns it, so the frontend never needs direct anon SELECT on profiles.

import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const initData = body.initData;

    if (!initData) {
      return new Response(
        JSON.stringify({ valid: false, error: "Missing initData" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
    if (!botToken) {
      return new Response(
        JSON.stringify({ valid: false, error: "Bot token not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Parse initData
    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash) {
      return new Response(
        JSON.stringify({ valid: false, error: "Missing hash in initData" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Build the data-check string
    params.delete("hash");
    // Sort using byte ordering (< / >) as required by Telegram's spec
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join("\n");

    // Create secret key from bot token
    const encoder = new TextEncoder();
    const secretKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode("WebAppData"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const secretKeyData = await crypto.subtle.sign("HMAC", secretKey, encoder.encode(botToken));

    // Compute HMAC of data-check string
    const hmacKey = await crypto.subtle.importKey(
      "raw",
      secretKeyData,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const computedHash = await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(dataCheckString));

    // Convert to hex string
    const hashHex = Array.from(new Uint8Array(computedHash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // Constant-time comparison to avoid leaking the expected hash via timing.
    let difference = 0;
    if (hashHex.length !== hash.length) {
      difference = 1;
    } else {
      for (let i = 0; i < hashHex.length; i++) {
        difference |= hashHex.charCodeAt(i) ^ hash.charCodeAt(i);
      }
    }
    const valid = difference === 0;

    // Check auth_date freshness (within 24 hours)
    let authDateValid = false;
    const authDate = params.get("auth_date");
    if (authDate) {
      const ageSeconds = Date.now() / 1000 - parseInt(authDate, 10);
      authDateValid = ageSeconds >= 0 && ageSeconds < 86400;
    }

    const isValid = valid && authDateValid;

    // Only include user when fully valid to prevent callers trusting stale identity
    let user = null;
    if (isValid) {
      const userJson = params.get("user");
      if (userJson) {
        try {
          user = JSON.parse(userJson);
        } catch {
          // ignore parse error
        }
      }
    }

    const referralCode = typeof body.referralCode === "string" && body.referralCode.trim()
      ? body.referralCode.trim()
      : null;

    let profile: unknown | null = null;
    if (isValid && user && typeof user.id === "number") {
      profile = await fetchProfile(user.id);
      if (!profile) {
        profile = await createProfile(user, referralCode);
      } else if (referralCode && !(profile as { referred_by?: string | null }).referred_by) {
        await applyReferral((profile as { id: string }).id, referralCode, user.id);
        profile = await fetchProfile(user.id);
      }
    }

    return new Response(
      JSON.stringify({
        valid: isValid,
        user,
        auth_date_valid: authDateValid,
        profile,
      }),
      {
        status: 200,
        headers: jsonHeaders,
      },
    );
  } catch (err) {
    console.error('verify-auth error:', err);
    return new Response(
      JSON.stringify({ valid: false, error: 'Verification failed' }),
      { status: 500, headers: jsonHeaders },
    );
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
