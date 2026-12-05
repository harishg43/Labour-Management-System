import {
  getAdminClient,
  getPublicClient,
  mobileLoginEmail,
  normalizeMobile,
  respond,
  runPublicHandler,
} from '../_shared/clients.ts';

Deno.serve((request) => runPublicHandler(request, async (req) => {
  const { mobile: rawMobile, password, role } = await req.json();
  if (typeof password !== 'string' || password.length < 1
    || !['manager', 'user'].includes(role)) {
    return respond({ error: 'Invalid mobile number or password.' }, 401);
  }

  let mobile: string;
  try {
    mobile = normalizeMobile(rawMobile);
  } catch {
    return respond({ error: 'Invalid mobile number or password.' }, 401);
  }

  const admin = getAdminClient();
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, email, owner_id, role, is_active')
    .eq('mobile_number', mobile)
    .eq('role', role)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile?.is_active || !profile.owner_id) {
    return respond({ error: 'Invalid mobile number or password.' }, 401);
  }

  const { data: estate, error: estateError } = await admin
    .from('estates')
    .select('is_active')
    .eq('id', profile.owner_id)
    .maybeSingle();
  if (estateError) throw estateError;
  if (!estate?.is_active) {
    return respond({ error: 'Invalid mobile number or password.' }, 401);
  }

  const email = profile.email || await mobileLoginEmail(mobile);
  const { data, error } = await getPublicClient().auth.signInWithPassword({ email, password });
  if (error || !data.session || data.user?.id !== profile.id) {
    return respond({ error: 'Invalid mobile number or password.' }, 401);
  }
  return respond({
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    },
  });
}));
