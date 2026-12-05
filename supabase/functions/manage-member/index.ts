import {
  getAdminClient,
  logOwnerAction,
  mobileLoginEmail,
  normalizeMobile,
  requireOwner,
  respond,
  runPublicHandler,
  validatePermissions,
} from '../_shared/clients.ts';

Deno.serve((request) => runPublicHandler(request, async (req) => {
  const admin = getAdminClient();
  const { user, profile: owner } = await requireOwner(req, admin);
  const body = await req.json();
  const action = body.action;

  if (action === 'create') {
    const role = body.role;
    if (!['manager', 'user'].includes(role)) {
      return respond({ error: 'Choose Manager or User.' }, 400);
    }
    if (typeof body.fullName !== 'string' || body.fullName.trim().length < 2
      || typeof body.password !== 'string' || body.password.length < 8) {
      return respond({ error: 'Enter a name and a password of at least 8 characters.' }, 400);
    }
    const mobile = normalizeMobile(body.mobile);
    const permissions = validatePermissions(body.permissions || {});
    const email = await mobileLoginEmail(mobile);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      app_metadata: {
        platform_role: role,
        owner_id: owner.owner_id,
        permissions,
        can_adjust_salary: Boolean(permissions.attendance?.adjust_salary),
      },
      user_metadata: {
        full_name: body.fullName.trim(),
        mobile_number: mobile,
      },
    });
    if (error) {
      if (error.message.toLowerCase().includes('already')) {
        return respond({ error: 'That mobile number is already assigned to an account.' }, 409);
      }
      throw error;
    }
    if (!data.user) throw new Error('Member account was not created.');

    await logOwnerAction(admin, owner.owner_id, owner, 'create', data.user.id);
    return respond({
      member: {
        id: data.user.id,
        full_name: body.fullName.trim(),
        mobile_number: mobile,
        role,
        is_active: true,
        permissions,
      },
    }, 201);
  }

  if (action !== 'update' && action !== 'reset_password') {
    return respond({ error: 'Unsupported account action.' }, 400);
  }

  if (typeof body.memberId !== 'string') {
    return respond({ error: 'Choose an account to update.' }, 400);
  }
  const { data: member, error: memberError } = await admin
    .from('profiles')
    .select('id, full_name, mobile_number, role, owner_id, is_active, permissions')
    .eq('id', body.memberId)
    .eq('owner_id', owner.owner_id)
    .in('role', ['manager', 'user'])
    .maybeSingle();
  if (memberError) throw memberError;
  if (!member) return respond({ error: 'Account not found in your estate.' }, 404);

  if (action === 'reset_password') {
    if (typeof body.password !== 'string' || body.password.length < 8) {
      return respond({ error: 'Use a password with at least 8 characters.' }, 400);
    }
    const { error } = await admin.auth.admin.updateUserById(member.id, {
      password: body.password,
    });
    if (error) throw error;
    await logOwnerAction(admin, owner.owner_id, owner, 'password_reset', member.id);
    return respond({ message: 'Password reset. Share the temporary password with the user securely.' });
  }

  const updates: Record<string, unknown> = {};
  const authUpdates: Record<string, unknown> = {};
  if (typeof body.fullName === 'string') {
    if (body.fullName.trim().length < 2) return respond({ error: 'Enter a valid name.' }, 400);
    updates.full_name = body.fullName.trim();
    authUpdates.user_metadata = { full_name: body.fullName.trim() };
  }
  if (typeof body.mobile === 'string') {
    const mobile = normalizeMobile(body.mobile);
    updates.mobile_number = mobile;
    authUpdates.email = await mobileLoginEmail(mobile);
    updates.email = authUpdates.email;
    authUpdates.email_confirm = true;
    authUpdates.user_metadata = {
      ...((authUpdates.user_metadata as Record<string, unknown> | undefined) || {}),
      mobile_number: mobile,
    };
  }
  if (body.permissions !== undefined) {
    const permissions = validatePermissions(body.permissions);
    updates.permissions = permissions;
    authUpdates.app_metadata = {
      platform_role: member.role,
      owner_id: owner.owner_id,
      permissions,
      can_adjust_salary: Boolean(permissions.attendance?.adjust_salary),
    };
  }
  if (typeof body.isActive === 'boolean') updates.is_active = body.isActive;

  if (Object.keys(authUpdates).length > 0) {
    const { error } = await admin.auth.admin.updateUserById(member.id, authUpdates);
    if (error) {
      if (error.message.toLowerCase().includes('already')) {
        return respond({ error: 'That mobile number is already assigned to an account.' }, 409);
      }
      throw error;
    }
  }
  if (Object.keys(updates).length > 0) {
    const { error } = await admin.from('profiles').update(updates).eq('id', member.id);
    if (error) throw error;
  }

  await logOwnerAction(admin, owner.owner_id, owner, 'update', member.id);
  return respond({ message: 'Account updated successfully.' });
}));
