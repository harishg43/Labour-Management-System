import {
  getAdminClient,
  respond,
  runPublicHandler,
} from '../_shared/clients.ts';

Deno.serve((request) => runPublicHandler(request, async (req) => {
  const { fullName, estateName, email } = await req.json();
  if (typeof fullName !== 'string' || fullName.trim().length < 2
    || typeof estateName !== 'string' || estateName.trim().length < 2
    || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return respond({ error: 'Enter a name, estate name, and valid email address.' }, 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const allowedEmails = (Deno.env.get('OWNER_REGISTRATION_ALLOWLIST') || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (!allowedEmails.includes(normalizedEmail)) {
    return respond({ error: 'Owner registration is not available for this address. Contact the platform administrator.' }, 403);
  }

  const admin = getAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(normalizedEmail, {
    data: {
      full_name: fullName.trim(),
      estate_name: estateName.trim(),
    },
  });
  if (error) {
    if (error.message.toLowerCase().includes('already')) {
      return respond({ error: 'An account already exists for that email address.' }, 409);
    }
    throw error;
  }
  if (!data.user) throw new Error('Owner invitation was not created.');

  try {
    const { error: estateError } = await admin.from('estates').insert({
      owner_user_id: data.user.id,
      name: estateName.trim(),
    });
    if (estateError) throw estateError;

    const { data: estate, error: lookupError } = await admin
      .from('estates')
      .select('id')
      .eq('owner_user_id', data.user.id)
      .single();
    if (lookupError) throw lookupError;

    const { error: profileError } = await admin.from('profiles').insert({
      id: data.user.id,
      full_name: fullName.trim(),
      email: normalizedEmail,
      plantation_name: estateName.trim(),
      role: 'owner',
      owner_id: estate.id,
      is_active: true,
      permissions: {},
      can_adjust_salary: true,
    });
    if (profileError) throw profileError;

    const { error: metadataError } = await admin.auth.admin.updateUserById(data.user.id, {
      app_metadata: {
        ...data.user.app_metadata,
        platform_role: 'owner',
        owner_id: estate.id,
      },
    });
    if (metadataError) throw metadataError;
  } catch (error) {
    const cleanupErrors: string[] = [];
    const { error: profileCleanupError } = await admin
      .from('profiles')
      .delete()
      .eq('id', data.user.id);
    if (profileCleanupError) cleanupErrors.push(profileCleanupError.message);

    const { data: estates, error: estatesError } = await admin
      .from('estates')
      .select('id')
      .eq('owner_user_id', data.user.id);
    if (estatesError) {
      cleanupErrors.push(estatesError.message);
    } else {
      for (const estate of estates || []) {
        const { error: activityError } = await admin
          .from('activity_logs')
          .delete()
          .eq('owner_id', estate.id);
        if (activityError) cleanupErrors.push(activityError.message);

        const { error: categoriesError } = await admin
          .from('work_categories')
          .delete()
          .eq('owner_id', estate.id);
        if (categoriesError) cleanupErrors.push(categoriesError.message);

        const { error: estateCleanupError } = await admin
          .from('estates')
          .delete()
          .eq('id', estate.id);
        if (estateCleanupError) cleanupErrors.push(estateCleanupError.message);
      }
    }

    const { error: authCleanupError } = await admin.auth.admin.deleteUser(data.user.id);
    if (authCleanupError) cleanupErrors.push(authCleanupError.message);
    if (cleanupErrors.length > 0) {
      console.error('Owner registration cleanup was incomplete.', cleanupErrors);
      throw new Error(
        `Owner registration failed. Cleanup was incomplete: ${cleanupErrors.join('; ')}`
      );
    }
    throw error;
  }

  return respond({ message: 'Invitation sent. Check your email to set a password and sign in.' }, 201);
}));
