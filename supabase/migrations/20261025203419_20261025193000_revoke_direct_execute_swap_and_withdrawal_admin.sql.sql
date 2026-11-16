/*
# Revoke direct database execution on swap_mnx_ton and process_withdrawal_admin

## Plain-English explanation

The `swap_mnx_ton` SQL function accepts a client-supplied TON market price parameter.
Although the `rpc` edge function now fetches the live price from CoinGecko before
calling the function, the function itself was still directly callable through the
PostgREST API (`POST /rest/v1/rpc/swap_mnx_ton`) by anyone holding the project's
public anon key. An attacker could call it directly with a fake price (e.g. 0.0001)
to swap MNX for TON at an artificial rate and drain their balance value.

This migration closes that bypass by revoking EXECUTE on both `swap_mnx_ton`
overloads from the `anon` and `authenticated` roles. The `rpc` edge function
authenticates with the `SUPABASE_SERVICE_ROLE_KEY`, which is not affected by these
revokes, so legitimate swaps initiated through the app continue to work.

It also revokes EXECUTE on `process_withdrawal_admin` from `authenticated` as
defense-in-depth. That function is only meant to be called by admin edge functions
using the service role; no app user should ever hold the authenticated role, but
removing the grant eliminates the risk entirely.

## Functions affected

- `public.swap_mnx_ton(uuid, bigint, text, numeric, numeric)` — the live-price
  overload that performs the actual swap. EXECUTE revoked from anon, authenticated.
- `public.swap_mnx_ton(uuid, bigint, text, numeric)` — the stub overload that
  always returns an error. EXECUTE revoked from anon, authenticated for consistency.
- `public.process_withdrawal_admin(uuid, text, text, text)` — admin withdrawal
  approval/rejection. EXECUTE revoked from authenticated (already revoked from anon).

## Security changes

- REVOKE EXECUTE on `swap_mnx_ton` (both overloads) FROM anon, authenticated.
- REVOKE EXECUTE on `process_withdrawal_admin` FROM authenticated.

## Important notes

1. The service role (used by all edge functions) retains EXECUTE and is unaffected.
2. No data is modified or deleted — this only changes permission grants.
3. These revokes are idempotent: re-running them on an already-revoked grant is a no-op.
*/

REVOKE EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM authenticated;