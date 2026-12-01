import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildCorsHeaders, isAdminAuthorized, isPlaceholderValue } from '../_shared/config.ts';

const corsHeaders = buildCorsHeaders('GET, POST, PUT, DELETE, OPTIONS', 'X-Admin-Secret');

const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

// Validate TON user-friendly address format (base64url, 48 chars, starts with U/E/k/0)
function isValidTonAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!/^[A-Za-z0-9_-]{48}$/.test(trimmed)) return false;
  if (!/^[UEk0]/i.test(trimmed)) return false;
  return true;
}

// Decode a TON user-friendly address and return its components for validation.
// Returns null if the address is malformed or fails CRC validation.
function decodeTonAddress(address: string): { workchain: number; hash: string; isBounceable: boolean; isTestnet: boolean } | null {
  const trimmed = address.trim();
  if (!/^[A-Za-z0-9_-]{48}$/.test(trimmed)) return null;

  let base64 = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  base64 += '='.repeat((4 - (base64.length % 4)) % 4);

  let bytes: Uint8Array;
  try {
    const binary = atob(base64);
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }

  if (bytes.length !== 36) return null;

  // CRC-16/XMODEM verification (TON address checksum)
  const data = bytes.slice(0, 34);
  const crc = bytes.slice(34, 36);
  const computedCrc = crc16xmodem(data);
  if (computedCrc[0] !== crc[0] || computedCrc[1] !== crc[1]) return null;

  const tag = bytes[0];
  const isBounceable = (tag & 0x40) === 0;
  const isTestnet = (tag & 0x80) !== 0;
  const workchain = bytes[1] >= 128 ? bytes[1] - 256 : bytes[1];
  const hash = Array.from(bytes.slice(2, 34)).map((b) => b.toString(16).padStart(2, '0')).join('');

  return { workchain, hash, isBounceable, isTestnet };
}

function crc16xmodem(data: Uint8Array): Uint8Array {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc <<= 1;
      }
      crc &= 0xffff;
    }
  }
  return new Uint8Array([(crc >> 8) & 0xff, crc & 0xff]);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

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
      if (
        typeof body.tonReceivingAddress !== 'string'
        || isPlaceholderValue(body.tonReceivingAddress)
        || body.tonReceivingAddress.trim() === 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E'
        || !isValidTonAddress(body.tonReceivingAddress)
      ) {
        return response({ error: 'Invalid TON address format. Must be a valid AUREVIX 48-character user-friendly address (e.g. UQ..., EQ...).' }, 400);
      }

      const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() || null : null;
      const newAddress = body.tonReceivingAddress.trim();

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
      if (typeof body.tonReceivingAddress !== 'string' || !body.tonReceivingAddress.trim()) {
        return response({ valid: false, error: 'Address cannot be empty.' }, 200);
      }
      const trimmed = body.tonReceivingAddress.trim();
      if (!/^[A-Za-z0-9_-]{48}$/.test(trimmed)) {
        return response({ valid: false, error: 'Address must be exactly 48 characters in base64url format.' }, 200);
      }
      if (!/^[UEk0]/i.test(trimmed)) {
        return response({ valid: false, error: 'Address must start with U, E, k, or 0.' }, 200);
      }
      const decoded = decodeTonAddress(trimmed);
      if (!decoded) {
        return response({ valid: false, error: 'Address failed checksum verification. The address may be corrupted or invalid.' }, 200);
      }
      if (decoded.isTestnet) {
        return response({ valid: false, error: 'Testnet addresses are not supported. Use a TON mainnet address.' }, 200);
      }
      return response({
        valid: true,
        details: {
          workchain: decoded.workchain,
          isBounceable: decoded.isBounceable,
          isTestnet: decoded.isTestnet,
          raw: `${decoded.workchain}:${decoded.hash}`,
        },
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

