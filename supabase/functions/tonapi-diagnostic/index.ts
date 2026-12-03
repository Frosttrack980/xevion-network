import {
  corsPreflightResponse,
  createJsonResponder,
  isAdminAuthorized,
  runTonApiAuthDiagnostic,
  TONAPI_DIAGNOSTIC_TIMEOUT_MS,
} from '../_shared/config.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'GET, POST, OPTIONS', 'X-Admin-Secret');
  }

  const response = createJsonResponder(req, 'GET, POST, OPTIONS', 'X-Admin-Secret');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return response({ error: 'Method not allowed' }, 405);
  }

  if (!isAdminAuthorized(req)) {
    return response({ error: 'Unauthorized' }, 401);
  }

  const tonApiKey = Deno.env.get('TONAPI_KEY');
  const status = await runTonApiAuthDiagnostic(tonApiKey, fetch, TONAPI_DIAGNOSTIC_TIMEOUT_MS);
  return response({ status }, 200);
});
