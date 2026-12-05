import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function handleOptions(request: Request) {
  return request.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) : null;
}

export function getAdminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) throw new Error('Server auth configuration is incomplete.');
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getPublicClient(accessToken?: string): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) throw new Error('Server auth configuration is incomplete.');
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: accessToken
      ? { headers: { Authorization: `Bearer ${accessToken}` } }
      : undefined,
  });
}

export function normalizeMobile(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Enter a valid mobile number.');
  const mobile = value.trim().replace(/[^\d+]/g, '');
  if (!/^\+?\d{7,15}$/.test(mobile)) throw new Error('Enter a valid mobile number.');
  return mobile;
}

export async function mobileLoginEmail(mobile: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(mobile)
  );
  const hash = Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
  return `${hash}@accounts.invalid`;
}

export async function requireOwner(request: Request, admin: SupabaseClient) {
  const authorization = request.headers.get('Authorization') || '';
  const token = authorization.replace(/^Bearer\s+/i, '');
  if (!token || token === authorization) throw new Error('Owner authorization is required.');

  const { data: userData, error: userError } = await getPublicClient(token).auth.getUser(token);
  if (userError || !userData.user) throw new Error('Owner authorization is required.');

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, full_name, email, owner_id, role, is_active')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile || profile.role !== 'owner' || !profile.is_active || !profile.owner_id) {
    throw new Error('Only an active estate owner can manage accounts.');
  }
  return { user: userData.user, profile };
}

export function validatePermissions(value: unknown) {
  const modules = [
    'dashboard', 'labourers', 'lands', 'attendance', 'work_management',
    'payments', 'advances', 'reports',
  ];
  const actions = ['view', 'add', 'edit', 'delete', 'adjust_salary'];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid permission settings.');
  }

  const permissions: Record<string, Record<string, boolean>> = {};
  for (const [moduleName, moduleValue] of Object.entries(value)) {
    if (!modules.includes(moduleName) || !moduleValue || typeof moduleValue !== 'object'
      || Array.isArray(moduleValue)) {
      throw new Error('Invalid permission settings.');
    }
    const modulePermissions: Record<string, boolean> = {};
    for (const [action, enabled] of Object.entries(moduleValue)) {
      if (!actions.includes(action) || typeof enabled !== 'boolean'
        || (action === 'adjust_salary' && moduleName !== 'attendance')) {
        throw new Error('Invalid permission settings.');
      }
      modulePermissions[action] = enabled;
    }
    if (Object.entries(modulePermissions).some(([action, enabled]) => action !== 'view' && enabled)) {
      modulePermissions.view = true;
    }
    permissions[moduleName] = modulePermissions;
  }
  return permissions;
}

export async function logOwnerAction(
  admin: SupabaseClient,
  ownerId: string,
  actor: { id: string; full_name: string; role: string },
  action: string,
  recordId: string
) {
  const { error } = await admin.from('activity_logs').insert({
    owner_id: ownerId,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    module: 'team',
    record_id: recordId,
  });
  if (error) throw error;
}

export async function runPublicHandler(
  request: Request,
  handler: (request: Request) => Promise<Response>
) {
  const options = handleOptions(request);
  if (options) return options;
  try {
    if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);
    return await handler(request);
  } catch (error) {
    console.error(error);
    return respond(
      { error: error instanceof Error ? error.message : 'Request could not be completed.' },
      400
    );
  }
}
