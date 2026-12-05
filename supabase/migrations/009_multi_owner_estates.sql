-- Multi-owner tenant isolation. Run only after migrations 001-008.
-- Legacy records were shared by the old single-estate application. This migration
-- maps them only when exactly one legacy admin exists; otherwise it stops before
-- making changes so the estate owner can resolve the mapping first.

DO $$
DECLARE
  legacy_admin_count INTEGER;
  duplicate_mobile_count INTEGER;
BEGIN
  IF to_regclass('public.estates') IS NULL THEN
    SELECT COUNT(*) INTO legacy_admin_count
    FROM public.profiles
    WHERE role = 'admin';

    IF legacy_admin_count <> 1 THEN
      RAISE EXCEPTION
        'Tenant migration stopped without changes: expected exactly one legacy admin profile to own the existing shared estate data, found %. Resolve the owner mapping before retrying.',
        legacy_admin_count;
    END IF;

    SELECT COUNT(*) INTO duplicate_mobile_count
    FROM (
      SELECT regexp_replace(btrim(phone), '[^0-9+]', '', 'g') AS mobile
      FROM public.profiles
      WHERE role IN ('manager', 'supervisor')
        AND NULLIF(regexp_replace(btrim(COALESCE(phone, '')), '[^0-9+]', '', 'g'), '') IS NOT NULL
      GROUP BY regexp_replace(btrim(phone), '[^0-9+]', '', 'g')
      HAVING COUNT(*) > 1
    ) duplicate_numbers;

    IF duplicate_mobile_count > 0 THEN
      RAISE EXCEPTION
        'Tenant migration stopped without changes: duplicate legacy manager mobile numbers prevent unambiguous mobile login. Resolve duplicates before retrying.';
    END IF;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.estates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS owner_id UUID,
  ADD COLUMN IF NOT EXISTS mobile_number TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::JSONB;

UPDATE public.profiles
SET mobile_number = NULLIF(regexp_replace(btrim(COALESCE(phone, '')), '[^0-9+]', '', 'g'), '')
WHERE mobile_number IS NULL;

DO $$
DECLARE
  constraint_row RECORD;
BEGIN
  FOR constraint_row IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', constraint_row.conname);
  END LOOP;
END;
$$;

UPDATE public.profiles SET role = 'owner' WHERE role = 'admin';
UPDATE public.profiles SET role = 'user' WHERE role = 'supervisor';

INSERT INTO public.estates (owner_user_id, name)
SELECT id, COALESCE(NULLIF(plantation_name, ''), 'Cardamom Plantation Estate')
FROM public.profiles
WHERE role = 'owner'
ON CONFLICT (owner_user_id) DO NOTHING;

UPDATE public.profiles p
SET owner_id = e.id
FROM public.estates e
WHERE p.owner_id IS NULL
  AND p.role IN ('owner', 'manager', 'user')
  AND e.owner_user_id = (
    SELECT owner_profile.id
    FROM public.profiles owner_profile
    WHERE owner_profile.role = 'owner'
    ORDER BY owner_profile.created_at, owner_profile.id
    LIMIT 1
  );

ALTER TABLE public.profiles
  ALTER COLUMN role SET DEFAULT 'pending',
  ADD CONSTRAINT profiles_role_saas_check
    CHECK (role IN ('owner', 'manager', 'user', 'pending')),
  ADD CONSTRAINT profiles_active_owner_check
    CHECK (
      (role = 'pending' AND owner_id IS NULL AND NOT is_active)
      OR (role IN ('owner', 'manager', 'user') AND owner_id IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_profiles_owner_role
  ON public.profiles(owner_id, role, is_active);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_mobile_login_unique
  ON public.profiles(mobile_number)
  WHERE role IN ('manager', 'user') AND mobile_number IS NOT NULL;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_owner_id_fkey
  FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT;

ALTER TABLE public.labourers ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE public.lands ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE public.work_categories ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE public.salary_payments ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE public.labour_advances ADD COLUMN IF NOT EXISTS owner_id UUID;

UPDATE public.labourers SET owner_id = (SELECT id FROM public.estates ORDER BY created_at, id LIMIT 1) WHERE owner_id IS NULL;
UPDATE public.lands SET owner_id = (SELECT id FROM public.estates ORDER BY created_at, id LIMIT 1) WHERE owner_id IS NULL;
UPDATE public.work_categories SET owner_id = (SELECT id FROM public.estates ORDER BY created_at, id LIMIT 1) WHERE owner_id IS NULL;
UPDATE public.attendance SET owner_id = (SELECT id FROM public.estates ORDER BY created_at, id LIMIT 1) WHERE owner_id IS NULL;
UPDATE public.salary_payments SET owner_id = (SELECT id FROM public.estates ORDER BY created_at, id LIMIT 1) WHERE owner_id IS NULL;
UPDATE public.labour_advances SET owner_id = (SELECT id FROM public.estates ORDER BY created_at, id LIMIT 1) WHERE owner_id IS NULL;

ALTER TABLE public.labourers
  ALTER COLUMN owner_id SET NOT NULL,
  ADD CONSTRAINT labourers_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT,
  ADD CONSTRAINT labourers_id_owner_key UNIQUE (id, owner_id);
ALTER TABLE public.lands
  ALTER COLUMN owner_id SET NOT NULL,
  ADD CONSTRAINT lands_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT;
ALTER TABLE public.work_categories
  ALTER COLUMN owner_id SET NOT NULL,
  ADD CONSTRAINT work_categories_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT;
ALTER TABLE public.attendance
  ALTER COLUMN owner_id SET NOT NULL,
  ADD CONSTRAINT attendance_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT,
  ADD CONSTRAINT attendance_labourer_owner_fkey
    FOREIGN KEY (labourer_id, owner_id)
    REFERENCES public.labourers(id, owner_id)
    ON DELETE CASCADE
    NOT VALID;
ALTER TABLE public.salary_payments
  ALTER COLUMN owner_id SET NOT NULL,
  ADD CONSTRAINT salary_payments_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT,
  ADD CONSTRAINT salary_payments_labourer_owner_fkey
    FOREIGN KEY (labourer_id, owner_id)
    REFERENCES public.labourers(id, owner_id)
    ON DELETE CASCADE
    NOT VALID;
ALTER TABLE public.labour_advances
  ALTER COLUMN owner_id SET NOT NULL,
  ADD CONSTRAINT labour_advances_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.estates(id) ON DELETE RESTRICT,
  ADD CONSTRAINT labour_advances_labourer_owner_fkey
    FOREIGN KEY (labourer_id, owner_id)
    REFERENCES public.labourers(id, owner_id)
    ON DELETE CASCADE
    NOT VALID;

ALTER TABLE public.profiles ALTER COLUMN owner_id SET NOT NULL;
ALTER TABLE public.attendance VALIDATE CONSTRAINT attendance_labourer_owner_fkey;
ALTER TABLE public.salary_payments VALIDATE CONSTRAINT salary_payments_labourer_owner_fkey;
ALTER TABLE public.labour_advances VALIDATE CONSTRAINT labour_advances_labourer_owner_fkey;

DO $$
DECLARE
  constraint_row RECORD;
BEGIN
  FOR constraint_row IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.work_categories'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (name)'
  LOOP
    EXECUTE format('ALTER TABLE public.work_categories DROP CONSTRAINT %I', constraint_row.conname);
  END LOOP;
END;
$$;

DROP INDEX IF EXISTS public.work_categories_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_work_categories_owner_name
  ON public.work_categories(owner_id, name);

CREATE OR REPLACE FUNCTION public.seed_estate_work_categories()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.work_categories (owner_id, name, description, is_default, is_active)
  VALUES
    (NEW.id, 'Cardamom Harvesting', 'Picking ripe cardamom capsules across plantation blocks', TRUE, TRUE),
    (NEW.id, 'Weed Removal', 'Manual weeding and clearing undergrowth around cardamom clumps', TRUE, TRUE),
    (NEW.id, 'Fertilizer Application', 'Applying organic manure, compost, or NPK fertilizers', TRUE, TRUE),
    (NEW.id, 'Pesticide Application', 'Spraying fungicides or pest control treatments', TRUE, TRUE),
    (NEW.id, 'Plant Maintenance', 'Trashing, pruning dried leaves, tillering, and mulching', TRUE, TRUE),
    (NEW.id, 'Cleaning', 'Clearing drainage channels, pathways, and drying yard maintenance', TRUE, TRUE),
    (NEW.id, 'Shade Tree Maintenance', 'Lopping and regulating overhead shade trees in the estate', TRUE, TRUE),
    (NEW.id, 'Other Work', 'General plantation support and miscellaneous estate tasks', TRUE, TRUE)
  ON CONFLICT (owner_id, name) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_estates_seed_work_categories ON public.estates;
CREATE TRIGGER trg_estates_seed_work_categories
  AFTER INSERT ON public.estates
  FOR EACH ROW EXECUTE FUNCTION public.seed_estate_work_categories();

UPDATE public.profiles
SET permissions = CASE role
  WHEN 'owner' THEN '{}'::JSONB
  WHEN 'manager' THEN jsonb_build_object(
    'dashboard', jsonb_build_object('view', TRUE),
    'labourers', jsonb_build_object('view', TRUE, 'add', TRUE, 'edit', TRUE),
    'lands', jsonb_build_object('view', TRUE, 'add', TRUE, 'edit', TRUE),
    'attendance', jsonb_build_object('view', TRUE, 'add', TRUE, 'edit', TRUE,
      'adjust_salary', COALESCE(can_adjust_salary, FALSE)),
    'work_management', jsonb_build_object('view', TRUE, 'add', TRUE, 'edit', TRUE),
    'advances', jsonb_build_object('view', TRUE, 'add', TRUE, 'edit', TRUE),
    'payments', jsonb_build_object('view', TRUE),
    'reports', jsonb_build_object('view', TRUE)
  )
  WHEN 'user' THEN jsonb_build_object(
    'dashboard', jsonb_build_object('view', TRUE),
    'attendance', jsonb_build_object('view', TRUE, 'add', TRUE),
    'reports', jsonb_build_object('view', TRUE)
  )
  ELSE '{}'::JSONB
END
WHERE role <> 'pending';

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.estates(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT 'System',
  actor_role TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  record_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_owner_created
  ON public.activity_logs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_created
  ON public.activity_logs(actor_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.current_owner_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p.owner_id
  FROM public.profiles p
  JOIN public.estates e ON e.id = p.owner_id AND e.is_active
  WHERE p.id = auth.uid()
    AND p.is_active
    AND p.role IN ('owner', 'manager', 'user')
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_profile_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT p.role
  FROM public.profiles p
  JOIN public.estates e ON e.id = p.owner_id AND e.is_active
  WHERE p.id = auth.uid() AND p.is_active
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_estate_permission(
  requested_module TEXT,
  requested_action TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT COALESCE((
    SELECT p.role = 'owner'
      OR COALESCE((p.permissions #>> ARRAY[requested_module, requested_action])::BOOLEAN, FALSE)
      OR (
        requested_module = 'attendance'
        AND requested_action = 'adjust_salary'
        AND p.can_adjust_salary
      )
    FROM public.profiles p
    JOIN public.estates e ON e.id = p.owner_id AND e.is_active
    WHERE p.id = auth.uid()
      AND p.is_active
      AND p.role IN ('owner', 'manager', 'user')
    LIMIT 1
  ), FALSE);
$$;

REVOKE ALL ON FUNCTION public.current_owner_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_profile_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_estate_permission(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_owner_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_profile_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_estate_permission(TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  provisioned_role TEXT;
  assigned_owner_id UUID;
  estate_id UUID;
BEGIN
  provisioned_role := NEW.raw_app_meta_data->>'platform_role';

  -- Public Supabase sign-ups do not receive an application profile or access.
  IF provisioned_role IS NULL OR provisioned_role NOT IN ('owner', 'manager', 'user') THEN
    RETURN NEW;
  END IF;

  IF provisioned_role = 'owner' THEN
    INSERT INTO public.estates (owner_user_id, name)
    VALUES (
      NEW.id,
      COALESCE(NULLIF(NEW.raw_user_meta_data->>'estate_name', ''), 'Cardamom Plantation Estate')
    )
    ON CONFLICT (owner_user_id) DO UPDATE
      SET name = EXCLUDED.name
    RETURNING id INTO estate_id;
    assigned_owner_id := estate_id;
  ELSE
    assigned_owner_id := NULLIF(NEW.raw_app_meta_data->>'owner_id', '')::UUID;
    IF assigned_owner_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.estates
      WHERE id = assigned_owner_id AND is_active
    ) THEN
      RAISE EXCEPTION 'A valid active estate is required for a member account.';
    END IF;
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, plantation_name, phone, mobile_number,
    role, owner_id, is_active, permissions, can_adjust_salary
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'estate_name', ''), 'Cardamom Plantation Estate'),
    NULLIF(NEW.raw_user_meta_data->>'mobile_number', ''),
    NULLIF(NEW.raw_user_meta_data->>'mobile_number', ''),
    provisioned_role,
    assigned_owner_id,
    TRUE,
    COALESCE((NEW.raw_app_meta_data->'permissions')::JSONB, '{}'::JSONB),
    COALESCE((NEW.raw_app_meta_data->>'can_adjust_salary')::BOOLEAN, FALSE)
  )
  ON CONFLICT (id) DO UPDATE
    SET role = EXCLUDED.role,
        owner_id = EXCLUDED.owner_id,
        is_active = TRUE,
        mobile_number = COALESCE(EXCLUDED.mobile_number, public.profiles.mobile_number),
        permissions = EXCLUDED.permissions,
        can_adjust_salary = EXCLUDED.can_adjust_salary;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.role IS DISTINCT FROM OLD.role
    OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.is_active IS DISTINCT FROM OLD.is_active
    OR NEW.permissions IS DISTINCT FROM OLD.permissions
    OR NEW.email IS DISTINCT FROM OLD.email
    OR NEW.mobile_number IS DISTINCT FROM OLD.mobile_number
    OR NEW.can_adjust_salary IS DISTINCT FROM OLD.can_adjust_salary
  THEN
    RAISE EXCEPTION 'Role, account status, owner, and login details are managed by the estate owner.';
  END IF;

  IF OLD.role <> 'owner'
     AND (
       NEW.plantation_name IS DISTINCT FROM OLD.plantation_name
       OR NEW.phone IS DISTINCT FROM OLD.phone
     )
  THEN
    RAISE EXCEPTION 'Only the estate owner can change estate settings.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_guard_update ON public.profiles;
CREATE TRIGGER trg_profiles_guard_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();

CREATE OR REPLACE FUNCTION public.sync_owner_estate_name()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.role = 'owner'
     AND NEW.plantation_name IS DISTINCT FROM OLD.plantation_name THEN
    UPDATE public.estates
    SET name = COALESCE(NULLIF(NEW.plantation_name, ''), 'Cardamom Plantation Estate'),
        updated_at = NOW()
    WHERE id = NEW.owner_id AND owner_user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sync_estate_name ON public.profiles;
CREATE TRIGGER trg_profiles_sync_estate_name
  AFTER UPDATE OF plantation_name ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_owner_estate_name();

CREATE OR REPLACE FUNCTION public.guard_tenant_record()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  actor_owner_id UUID;
  related_owner_id UUID;
BEGIN
  actor_owner_id := public.current_owner_id();

  IF auth.uid() IS NULL THEN
    IF current_setting('request.jwt.claim.role', TRUE) = 'anon' THEN
      RAISE EXCEPTION 'Authentication is required.';
    END IF;
    RETURN NEW;
  END IF;

  IF actor_owner_id IS NULL THEN
    RAISE EXCEPTION 'An active estate membership is required.';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.owner_id IS DISTINCT FROM actor_owner_id THEN
    RAISE EXCEPTION 'You cannot modify another estate''s records.';
  END IF;

  NEW.owner_id := actor_owner_id;

  IF TG_TABLE_NAME IN ('attendance', 'salary_payments', 'labour_advances')
     AND NEW.labourer_id IS NOT NULL THEN
    SELECT owner_id INTO related_owner_id
    FROM public.labourers WHERE id = NEW.labourer_id;
    IF related_owner_id IS DISTINCT FROM actor_owner_id THEN
      RAISE EXCEPTION 'The selected labourer does not belong to your estate.';
    END IF;
  END IF;

  IF TG_TABLE_NAME IN ('attendance', 'labour_advances')
     AND NEW.land_id IS NOT NULL THEN
    SELECT owner_id INTO related_owner_id
    FROM public.lands WHERE id = NEW.land_id;
    IF related_owner_id IS DISTINCT FROM actor_owner_id THEN
      RAISE EXCEPTION 'The selected land does not belong to your estate.';
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'attendance' AND NEW.work_category_id IS NOT NULL THEN
    SELECT owner_id INTO related_owner_id
    FROM public.work_categories WHERE id = NEW.work_category_id;
    IF related_owner_id IS DISTINCT FROM actor_owner_id THEN
      RAISE EXCEPTION 'The selected work category does not belong to your estate.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tenant_owner_labourers ON public.labourers;
CREATE TRIGGER trg_tenant_owner_labourers BEFORE INSERT OR UPDATE ON public.labourers
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_record();
DROP TRIGGER IF EXISTS trg_tenant_owner_lands ON public.lands;
CREATE TRIGGER trg_tenant_owner_lands BEFORE INSERT OR UPDATE ON public.lands
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_record();
DROP TRIGGER IF EXISTS trg_tenant_owner_work_categories ON public.work_categories;
CREATE TRIGGER trg_tenant_owner_work_categories BEFORE INSERT OR UPDATE ON public.work_categories
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_record();
DROP TRIGGER IF EXISTS trg_tenant_owner_attendance ON public.attendance;
CREATE TRIGGER trg_tenant_owner_attendance BEFORE INSERT OR UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_record();
DROP TRIGGER IF EXISTS trg_tenant_owner_salary_payments ON public.salary_payments;
CREATE TRIGGER trg_tenant_owner_salary_payments BEFORE INSERT OR UPDATE ON public.salary_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_record();
DROP TRIGGER IF EXISTS trg_tenant_owner_labour_advances ON public.labour_advances;
CREATE TRIGGER trg_tenant_owner_labour_advances BEFORE INSERT OR UPDATE ON public.labour_advances
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_record();

CREATE OR REPLACE FUNCTION public.validate_attendance_salary()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  registered_salary NUMERIC(10, 2);
  labourer_owner_id UUID;
BEGIN
  IF NEW.labourer_id IS NULL THEN
    IF btrim(COALESCE(NEW.labourer_name, '')) = '' THEN
      RAISE EXCEPTION 'Labour name is required for manual attendance';
    END IF;
    NEW.salary_adjusted := FALSE;
    RETURN NEW;
  END IF;

  SELECT daily_salary, owner_id
  INTO registered_salary, labourer_owner_id
  FROM public.labourers
  WHERE id = NEW.labourer_id;

  IF registered_salary IS NULL OR labourer_owner_id IS DISTINCT FROM NEW.owner_id THEN
    RAISE EXCEPTION 'Labourer not found in this estate.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.daily_salary_snapshot IS DISTINCT FROM registered_salary
       AND auth.uid() IS NOT NULL
       AND NOT public.has_estate_permission('attendance', 'adjust_salary') THEN
      RAISE EXCEPTION 'Permission denied: you do not have permission to adjust daily salary.';
    END IF;
    NEW.salary_adjusted := NEW.daily_salary_snapshot IS DISTINCT FROM registered_salary;
  ELSIF NEW.daily_salary_snapshot IS DISTINCT FROM OLD.daily_salary_snapshot THEN
    IF auth.uid() IS NOT NULL
       AND NOT public.has_estate_permission('attendance', 'adjust_salary') THEN
      RAISE EXCEPTION 'Permission denied: you do not have permission to adjust daily salary.';
    END IF;
    NEW.salary_adjusted := NEW.daily_salary_snapshot IS DISTINCT FROM registered_salary;
  END IF;

  IF NEW.labourer_name = '' THEN
    SELECT name INTO NEW.labourer_name
    FROM public.labourers WHERE id = NEW.labourer_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_estate_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  affected_owner_id UUID;
  affected_record_id UUID;
  actor UUID := auth.uid();
  actor_display_name TEXT;
  actor_display_role TEXT;
  activity_module TEXT;
  activity_action TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    affected_owner_id := OLD.owner_id;
    affected_record_id := OLD.id;
    activity_action := 'delete';
  ELSE
    affected_owner_id := NEW.owner_id;
    affected_record_id := NEW.id;
    activity_action := CASE WHEN TG_OP = 'INSERT' THEN 'create' ELSE 'update' END;
  END IF;

  IF TG_TABLE_NAME = 'work_categories' AND actor IS NULL THEN
    IF (TG_OP = 'DELETE' AND OLD.is_default)
       OR (TG_OP <> 'DELETE' AND NEW.is_default) THEN
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  activity_module := CASE TG_TABLE_NAME
    WHEN 'labourers' THEN 'labourers'
    WHEN 'lands' THEN 'lands'
    WHEN 'work_categories' THEN 'work_management'
    WHEN 'attendance' THEN 'attendance'
    WHEN 'salary_payments' THEN 'payments'
    WHEN 'labour_advances' THEN 'advances'
    ELSE TG_TABLE_NAME
  END;

  SELECT full_name, role INTO actor_display_name, actor_display_role
  FROM public.profiles WHERE id = actor;

  INSERT INTO public.activity_logs (
    owner_id, actor_id, actor_name, actor_role, action, module, record_id
  )
  VALUES (
    affected_owner_id,
    actor,
    COALESCE(actor_display_name, 'System'),
    COALESCE(actor_display_role, 'system'),
    activity_action,
    activity_module,
    affected_record_id
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_labourers ON public.labourers;
CREATE TRIGGER trg_activity_labourers AFTER INSERT OR UPDATE OR DELETE ON public.labourers
  FOR EACH ROW EXECUTE FUNCTION public.log_estate_activity();
DROP TRIGGER IF EXISTS trg_activity_lands ON public.lands;
CREATE TRIGGER trg_activity_lands AFTER INSERT OR UPDATE OR DELETE ON public.lands
  FOR EACH ROW EXECUTE FUNCTION public.log_estate_activity();
DROP TRIGGER IF EXISTS trg_activity_work_categories ON public.work_categories;
CREATE TRIGGER trg_activity_work_categories AFTER INSERT OR UPDATE OR DELETE ON public.work_categories
  FOR EACH ROW EXECUTE FUNCTION public.log_estate_activity();
DROP TRIGGER IF EXISTS trg_activity_attendance ON public.attendance;
CREATE TRIGGER trg_activity_attendance AFTER INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.log_estate_activity();
DROP TRIGGER IF EXISTS trg_activity_salary_payments ON public.salary_payments;
CREATE TRIGGER trg_activity_salary_payments AFTER INSERT OR UPDATE OR DELETE ON public.salary_payments
  FOR EACH ROW EXECUTE FUNCTION public.log_estate_activity();
DROP TRIGGER IF EXISTS trg_activity_labour_advances ON public.labour_advances;
CREATE TRIGGER trg_activity_labour_advances AFTER INSERT OR UPDATE OR DELETE ON public.labour_advances
  FOR EACH ROW EXECUTE FUNCTION public.log_estate_activity();

INSERT INTO public.work_categories (owner_id, name, description, is_default, is_active)
SELECT estate.id, defaults.name, defaults.description, TRUE, TRUE
FROM public.estates estate
CROSS JOIN (VALUES
  ('Cardamom Harvesting', 'Picking ripe cardamom capsules across plantation blocks'),
  ('Weed Removal', 'Manual weeding and clearing undergrowth around cardamom clumps'),
  ('Fertilizer Application', 'Applying organic manure, compost, or NPK fertilizers'),
  ('Pesticide Application', 'Spraying fungicides or pest control treatments'),
  ('Plant Maintenance', 'Trashing, pruning dried leaves, tillering, and mulching'),
  ('Cleaning', 'Clearing drainage channels, pathways, and drying yard maintenance'),
  ('Shade Tree Maintenance', 'Lopping and regulating overhead shade trees in the estate'),
  ('Other Work', 'General plantation support and miscellaneous estate tasks')
) AS defaults(name, description)
ON CONFLICT (owner_id, name) DO NOTHING;

ALTER TABLE public.estates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labourers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labour_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  target_table TEXT;
  policy_row RECORD;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'profiles', 'labourers', 'lands', 'work_categories',
    'attendance', 'salary_payments', 'labour_advances', 'activity_logs', 'estates'
  ]
  LOOP
    FOR policy_row IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = target_table
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', policy_row.policyname, target_table);
    END LOOP;
  END LOOP;
END;
$$;

CREATE POLICY estates_select_own
  ON public.estates FOR SELECT TO authenticated
  USING (id = public.current_owner_id());

CREATE POLICY profiles_select_estate
  ON public.profiles FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR (
      owner_id = public.current_owner_id()
      AND public.current_profile_role() = 'owner'
    )
  );
CREATE POLICY profiles_update_self
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() AND is_active AND owner_id = public.current_owner_id())
  WITH CHECK (id = auth.uid() AND owner_id = public.current_owner_id());

CREATE POLICY labourers_select_permission
  ON public.labourers FOR SELECT TO authenticated
  USING (
    owner_id = public.current_owner_id()
    AND (
      public.has_estate_permission('labourers', 'view')
      OR public.has_estate_permission('reports', 'view')
      OR public.has_estate_permission('payments', 'view')
    )
  );
CREATE POLICY labourers_insert_permission
  ON public.labourers FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('labourers', 'add'));
CREATE POLICY labourers_update_permission
  ON public.labourers FOR UPDATE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('labourers', 'edit'))
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('labourers', 'edit'));
CREATE POLICY labourers_delete_permission
  ON public.labourers FOR DELETE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('labourers', 'delete'));

CREATE POLICY lands_select_permission
  ON public.lands FOR SELECT TO authenticated
  USING (
    owner_id = public.current_owner_id()
    AND (
      public.has_estate_permission('lands', 'view')
      OR public.has_estate_permission('reports', 'view')
    )
  );
CREATE POLICY lands_insert_permission
  ON public.lands FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('lands', 'add'));
CREATE POLICY lands_update_permission
  ON public.lands FOR UPDATE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('lands', 'edit'))
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('lands', 'edit'));
CREATE POLICY lands_delete_permission
  ON public.lands FOR DELETE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('lands', 'delete'));

CREATE POLICY work_categories_select_permission
  ON public.work_categories FOR SELECT TO authenticated
  USING (
    owner_id = public.current_owner_id()
    AND (
      public.has_estate_permission('work_management', 'view')
      OR public.has_estate_permission('reports', 'view')
    )
  );
CREATE POLICY work_categories_insert_permission
  ON public.work_categories FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('work_management', 'add'));
CREATE POLICY work_categories_update_permission
  ON public.work_categories FOR UPDATE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('work_management', 'edit'))
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('work_management', 'edit'));
CREATE POLICY work_categories_delete_permission
  ON public.work_categories FOR DELETE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('work_management', 'delete'));

CREATE POLICY attendance_select_permission
  ON public.attendance FOR SELECT TO authenticated
  USING (
    owner_id = public.current_owner_id()
    AND (
      public.has_estate_permission('attendance', 'view')
      OR public.has_estate_permission('reports', 'view')
      OR public.has_estate_permission('payments', 'view')
    )
  );
CREATE POLICY attendance_insert_permission
  ON public.attendance FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('attendance', 'add'));
CREATE POLICY attendance_update_permission
  ON public.attendance FOR UPDATE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('attendance', 'edit'))
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('attendance', 'edit'));
CREATE POLICY attendance_delete_permission
  ON public.attendance FOR DELETE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('attendance', 'delete'));

CREATE POLICY salary_payments_select_permission
  ON public.salary_payments FOR SELECT TO authenticated
  USING (
    owner_id = public.current_owner_id()
    AND (
      public.has_estate_permission('payments', 'view')
      OR public.has_estate_permission('reports', 'view')
    )
  );
CREATE POLICY salary_payments_insert_permission
  ON public.salary_payments FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('payments', 'add'));
CREATE POLICY salary_payments_update_permission
  ON public.salary_payments FOR UPDATE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('payments', 'edit'))
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('payments', 'edit'));
CREATE POLICY salary_payments_delete_permission
  ON public.salary_payments FOR DELETE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('payments', 'delete'));

CREATE POLICY labour_advances_select_permission
  ON public.labour_advances FOR SELECT TO authenticated
  USING (
    owner_id = public.current_owner_id()
    AND (
      public.has_estate_permission('advances', 'view')
      OR public.has_estate_permission('reports', 'view')
      OR public.has_estate_permission('payments', 'view')
    )
  );
CREATE POLICY labour_advances_insert_permission
  ON public.labour_advances FOR INSERT TO authenticated
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('advances', 'add'));
CREATE POLICY labour_advances_update_permission
  ON public.labour_advances FOR UPDATE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('advances', 'edit'))
  WITH CHECK (owner_id = public.current_owner_id() AND public.has_estate_permission('advances', 'edit'));
CREATE POLICY labour_advances_delete_permission
  ON public.labour_advances FOR DELETE TO authenticated
  USING (owner_id = public.current_owner_id() AND public.has_estate_permission('advances', 'delete'));

CREATE POLICY activity_logs_owner_select
  ON public.activity_logs FOR SELECT TO authenticated
  USING (owner_id = public.current_owner_id() AND public.current_profile_role() = 'owner');

DROP POLICY IF EXISTS "Admins can view salary payment screenshots" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload salary payment screenshots" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete salary payment screenshots" ON storage.objects;

CREATE POLICY estate_payment_screenshot_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'salary-payment-screenshots'
    AND public.has_estate_permission('payments', 'view')
    AND EXISTS (
      SELECT 1 FROM public.salary_payments payment
      WHERE payment.owner_id = public.current_owner_id()
        AND payment.screenshot_path = storage.objects.name
    )
  );
CREATE POLICY estate_payment_screenshot_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'salary-payment-screenshots'
    AND public.has_estate_permission('payments', 'add')
    AND (storage.foldername(name))[1] = public.current_owner_id()::TEXT
    AND (storage.foldername(name))[2] = auth.uid()::TEXT
  );
CREATE POLICY estate_payment_screenshot_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'salary-payment-screenshots'
    AND (
      (
        public.has_estate_permission('payments', 'edit')
        AND EXISTS (
          SELECT 1 FROM public.salary_payments payment
          WHERE payment.owner_id = public.current_owner_id()
            AND payment.screenshot_path = storage.objects.name
        )
      )
      OR (
        public.has_estate_permission('payments', 'add')
        AND (storage.foldername(name))[1] = public.current_owner_id()::TEXT
        AND (storage.foldername(name))[2] = auth.uid()::TEXT
      )
    )
  );

CREATE OR REPLACE FUNCTION public.validate_salary_payment_screenshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, storage
AS $$
BEGIN
  IF NEW.payment_method = 'GPay' THEN
    IF NULLIF(BTRIM(NEW.screenshot_path), '') IS NULL THEN
      RAISE EXCEPTION 'A screenshot is required for GPay payments.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM storage.objects
      WHERE bucket_id = 'salary-payment-screenshots'
        AND name = NEW.screenshot_path
        AND (
          (storage.foldername(name))[1] = NEW.owner_id::TEXT
          OR (
            TG_OP = 'UPDATE'
            AND NEW.screenshot_path IS NOT DISTINCT FROM OLD.screenshot_path
          )
        )
    ) THEN
      RAISE EXCEPTION 'The uploaded GPay screenshot could not be found in this estate.';
    END IF;
  ELSIF NEW.payment_method = 'Cash' AND NEW.screenshot_path IS NOT NULL THEN
    RAISE EXCEPTION 'Cash payments must not include a screenshot.';
  END IF;

  RETURN NEW;
END;
$$;
