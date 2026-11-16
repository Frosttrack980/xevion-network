/*
# Hide spin prize probabilities from client

## Why
The `spin_prizes` table has a SELECT policy allowing anon/authenticated to read all columns,
including `probability`. Although the UI doesn't display it, the column is visible in network
traffic. Probabilities must remain private to the backend and admin only.

## Changes
1. Revoke column-level SELECT on `probability` from anon and authenticated roles.
   The SECURITY DEFINER `process_spin` function runs as the table owner, so it bypasses
   column privileges and can still read probabilities.
2. Grant SELECT on all other columns explicitly (id, prize_value, label, prize_order,
   color, is_active, created_at) so the client can still fetch prize display data.
*/

-- Revoke broad table-level SELECT, then grant column-level without probability
REVOKE ALL ON spin_prizes FROM anon, authenticated;

-- Grant SELECT only on non-sensitive columns
GRANT SELECT (id, prize_value, label, prize_order, color, is_active, created_at)
  ON spin_prizes TO anon, authenticated;

-- Keep insert/update/delete for admin tooling (admin dashboard uses service role key,
-- which bypasses RLS, but keep the policies for authenticated if needed later)
GRANT INSERT (id, prize_value, label, probability, prize_order, color, is_active, created_at)
  ON spin_prizes TO anon, authenticated;
GRANT UPDATE (id, prize_value, label, probability, prize_order, color, is_active, created_at)
  ON spin_prizes TO anon, authenticated;
