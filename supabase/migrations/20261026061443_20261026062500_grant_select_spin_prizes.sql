/*
# Grant SELECT on spin_prizes for public reads

## Plain-English purpose
The spin wheel reads prize definitions directly from the `spin_prizes` table. It has a SELECT policy allowing anon/authenticated reads, but the SELECT privilege itself was missing after the lockdown, so the spin wheel would show no prizes.

## Security changes
- Grant SELECT on `spin_prizes` to `anon` and `authenticated` (read-only; the existing anon_select_spin_prizes policy already permits all rows).
- No other privileges granted. service_role already has full access.
*/

GRANT SELECT ON TABLE public.spin_prizes TO anon, authenticated;
