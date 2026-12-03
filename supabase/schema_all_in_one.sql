-- ============================================================================
-- Cardamom Labour Management System - Combined Supabase Setup Script
-- Run this in Supabase SQL Editor if deploying without Supabase CLI.
-- Combines migrations 001, 002, and 003 cleanly and idempotently.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 2. Profiles table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Plantation Admin',
  email TEXT,
  plantation_name TEXT NOT NULL DEFAULT 'Green Valley Cardamom Estate',
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'manager', 'supervisor')),
  can_adjust_salary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_count INTEGER;
  assigned_role TEXT;
  assigned_adjust BOOLEAN;
BEGIN
  SELECT COUNT(*) INTO existing_count FROM public.profiles;
  IF existing_count = 0 THEN
    assigned_role := 'admin';
    assigned_adjust := TRUE;
  ELSE
    assigned_role := COALESCE(NEW.raw_user_meta_data->>'role', 'manager');
    IF assigned_role NOT IN ('admin', 'manager', 'supervisor') THEN
      assigned_role := 'manager';
    END IF;
    assigned_adjust := CASE WHEN assigned_role = 'admin' THEN TRUE ELSE FALSE END;
  END IF;

  INSERT INTO public.profiles (id, full_name, email, plantation_name, role, can_adjust_salary)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'plantation_name', ''), 'Cardamom Plantation Estate'),
    assigned_role,
    assigned_adjust
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 3. Labourers table
CREATE SEQUENCE IF NOT EXISTS public.labour_code_seq START 1 INCREMENT 1;

CREATE TABLE IF NOT EXISTS public.labourers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  labour_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  labour_type TEXT NOT NULL DEFAULT 'Local',
  daily_salary NUMERIC(10, 2) NOT NULL CHECK (daily_salary >= 0),
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.labourers
  ADD COLUMN IF NOT EXISTS labour_type TEXT;
UPDATE public.labourers SET labour_type = 'Local' WHERE labour_type IS NULL;
ALTER TABLE public.labourers
  ALTER COLUMN labour_type SET DEFAULT 'Local',
  ALTER COLUMN labour_type SET NOT NULL;
ALTER TABLE public.labourers
  DROP CONSTRAINT IF EXISTS labourers_labour_type_check;
ALTER TABLE public.labourers
  ADD CONSTRAINT labourers_labour_type_check
  CHECK (labour_type IN ('Local', 'Hindi', 'Own Person'));

CREATE OR REPLACE FUNCTION public.generate_labour_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.labour_code IS NULL OR btrim(NEW.labour_code) = '' THEN
    NEW.labour_code := 'CL-' || LPAD(nextval('public.labour_code_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_labourers_code ON public.labourers;
CREATE TRIGGER trg_labourers_code
  BEFORE INSERT ON public.labourers
  FOR EACH ROW
  EXECUTE FUNCTION public.generate_labour_code();

DROP TRIGGER IF EXISTS trg_labourers_updated_at ON public.labourers;
CREATE TRIGGER trg_labourers_updated_at
  BEFORE UPDATE ON public.labourers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_labourers_status ON public.labourers(status);
CREATE INDEX IF NOT EXISTS idx_labourers_name ON public.labourers(name);
CREATE INDEX IF NOT EXISTS idx_labourers_mobile ON public.labourers(mobile);

-- 4. Work Categories table
CREATE TABLE IF NOT EXISTS public.work_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_work_categories_updated_at ON public.work_categories;
CREATE TRIGGER trg_work_categories_updated_at
  BEFORE UPDATE ON public.work_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Attendance table
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  labourer_id UUID NOT NULL REFERENCES public.labourers(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Half Day')),
  work_category_id UUID REFERENCES public.work_categories(id) ON DELETE SET NULL,
  work_performed TEXT NOT NULL,
  daily_salary_snapshot NUMERIC(10, 2) NOT NULL CHECK (daily_salary_snapshot >= 0),
  earned_salary NUMERIC(10, 2) GENERATED ALWAYS AS (
    CASE status
      WHEN 'Present' THEN daily_salary_snapshot
      WHEN 'Half Day' THEN ROUND(daily_salary_snapshot * 0.5, 2)
      ELSE 0.00
    END
  ) STORED,
  salary_adjusted BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_attendance_labourer_date UNIQUE (labourer_id, attendance_date)
);

CREATE OR REPLACE FUNCTION public.validate_attendance_salary()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  registered_salary NUMERIC(10, 2);
  user_can_adjust BOOLEAN;
BEGIN
  SELECT daily_salary INTO registered_salary
  FROM public.labourers
  WHERE id = NEW.labourer_id;

  IF registered_salary IS NULL THEN
    RAISE EXCEPTION 'Labourer not found';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.daily_salary_snapshot IS NULL THEN
      NEW.daily_salary_snapshot := registered_salary;
      NEW.salary_adjusted := FALSE;
    ELSIF NEW.daily_salary_snapshot <> registered_salary THEN
      IF auth.uid() IS NOT NULL THEN
        SELECT (role = 'admin' OR can_adjust_salary) INTO user_can_adjust
        FROM public.profiles
        WHERE id = auth.uid();

        IF NOT COALESCE(user_can_adjust, FALSE) THEN
          RAISE EXCEPTION 'Permission denied: you do not have permission to adjust daily salary';
        END IF;
      END IF;
      NEW.salary_adjusted := TRUE;
    ELSE
      NEW.salary_adjusted := FALSE;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.daily_salary_snapshot <> OLD.daily_salary_snapshot THEN
      IF auth.uid() IS NOT NULL THEN
        SELECT (role = 'admin' OR can_adjust_salary) INTO user_can_adjust
        FROM public.profiles
        WHERE id = auth.uid();

        IF NOT COALESCE(user_can_adjust, FALSE) THEN
          RAISE EXCEPTION 'Permission denied: you do not have permission to adjust daily salary';
        END IF;
      END IF;
      NEW.salary_adjusted := (NEW.daily_salary_snapshot <> registered_salary);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_validate_salary ON public.attendance;
CREATE TRIGGER trg_attendance_validate_salary
  BEFORE INSERT OR UPDATE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_attendance_salary();

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_attendance_date ON public.attendance(attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_labourer_date ON public.attendance(labourer_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_work_category ON public.attendance(work_category_id);

-- 6. Salary Payments table
CREATE TABLE IF NOT EXISTS public.salary_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  labourer_id UUID NOT NULL REFERENCES public.labourers(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  payment_amount NUMERIC(10, 2) GENERATED ALWAYS AS (amount) STORED,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('GPay', 'Cash', 'Bank', 'UPI', 'Bank Transfer')),
  payment_done_by TEXT CHECK (payment_done_by IS NULL OR payment_done_by IN ('Me', 'Owner', 'Other Person')),
  other_person_name TEXT,
  screenshot_path TEXT,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT salary_payments_other_person_name_check CHECK (
    (payment_done_by = 'Other Person' AND NULLIF(BTRIM(other_person_name), '') IS NOT NULL)
    OR (payment_done_by IS DISTINCT FROM 'Other Person' AND other_person_name IS NULL)
  )
);

DROP TRIGGER IF EXISTS trg_salary_payments_updated_at ON public.salary_payments;
CREATE TRIGGER trg_salary_payments_updated_at
  BEFORE UPDATE ON public.salary_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_salary_payments_labourer ON public.salary_payments(labourer_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_salary_payments_date ON public.salary_payments(payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_salary_payments_done_by_date ON public.salary_payments(payment_done_by, payment_date DESC);

CREATE OR REPLACE FUNCTION public.validate_salary_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total_earned NUMERIC;
  total_advances NUMERIC;
  total_paid NUMERIC;
  outstanding NUMERIC;
BEGIN
  IF NEW.payment_method IS NULL
     OR (
       NEW.payment_method NOT IN ('GPay', 'Cash')
       AND NOT (
         TG_OP = 'UPDATE'
         AND NEW.payment_method IS NOT DISTINCT FROM OLD.payment_method
         AND OLD.payment_method IN ('UPI', 'Bank', 'Bank Transfer')
       )
     ) THEN
    RAISE EXCEPTION 'Payment method must be GPay or Cash.';
  END IF;

  IF NEW.payment_done_by IS NULL
     AND (TG_OP = 'INSERT' OR OLD.payment_done_by IS NOT NULL) THEN
    RAISE EXCEPTION 'Select who completed the payment.';
  END IF;

  IF NEW.payment_done_by = 'Other Person'
     AND NULLIF(BTRIM(NEW.other_person_name), '') IS NULL THEN
    RAISE EXCEPTION 'Enter the name of the person who completed the payment.';
  END IF;

  IF NEW.payment_done_by IS DISTINCT FROM 'Other Person'
     AND NEW.other_person_name IS NOT NULL THEN
    RAISE EXCEPTION 'Other person name is only allowed when payment was done by Other Person.';
  END IF;

  IF TG_OP = 'INSERT' AND NEW.labourer_id IS NULL THEN
    RAISE EXCEPTION 'Select a registered labourer for a new salary payment.';
  END IF;

  IF TG_OP = 'INSERT'
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.labourer_id IS DISTINCT FROM OLD.labourer_id THEN
    IF NEW.labourer_id IS NOT NULL THEN
      PERFORM 1
      FROM public.labourers
      WHERE id = NEW.labourer_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'The selected labourer does not exist.';
      END IF;

      SELECT COALESCE(SUM(earned_salary), 0)
      INTO total_earned
      FROM public.attendance
      WHERE labourer_id = NEW.labourer_id;

      SELECT COALESCE(SUM(amount), 0)
      INTO total_advances
      FROM public.labour_advances
      WHERE labourer_id = NEW.labourer_id;

      SELECT COALESCE(SUM(amount), 0)
      INTO total_paid
      FROM public.salary_payments
      WHERE labourer_id = NEW.labourer_id
        AND id <> NEW.id;

      outstanding := GREATEST(0, ROUND(total_earned - total_advances - total_paid, 2));
      IF NEW.amount > outstanding THEN
        RAISE EXCEPTION 'Payment amount exceeds outstanding salary balance (%).', outstanding;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_salary_payments_validate ON public.salary_payments;
CREATE TRIGGER trg_salary_payments_validate
  BEFORE INSERT OR UPDATE ON public.salary_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_salary_payment();

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'salary-payment-screenshots',
  'salary-payment-screenshots',
  FALSE,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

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
    ) THEN
      RAISE EXCEPTION 'The uploaded GPay screenshot could not be found.';
    END IF;
  ELSIF NEW.payment_method = 'Cash' AND NEW.screenshot_path IS NOT NULL THEN
    RAISE EXCEPTION 'Cash payments must not include a screenshot.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_salary_payments_validate_screenshot ON public.salary_payments;
CREATE TRIGGER trg_salary_payments_validate_screenshot
  BEFORE INSERT OR UPDATE ON public.salary_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_salary_payment_screenshot();

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- 7. Labour Advances table
CREATE TABLE IF NOT EXISTS public.labour_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  labourer_id UUID NOT NULL REFERENCES public.labourers(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  advance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Bank', 'UPI')),
  notes TEXT NOT NULL DEFAULT '',
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_labour_advances_updated_at ON public.labour_advances;
CREATE TRIGGER trg_labour_advances_updated_at
  BEFORE UPDATE ON public.labour_advances
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_labour_advances_labourer ON public.labour_advances(labourer_id, advance_date DESC);
CREATE INDEX IF NOT EXISTS idx_labour_advances_date ON public.labour_advances(advance_date DESC);

-- 8. Row Level Security Policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labourers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labour_advances ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles" ON public.profiles FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile or admin updates any" ON public.profiles;
CREATE POLICY "Users can update own profile or admin updates any" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id OR public.is_admin()) WITH CHECK (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can view labourers" ON public.labourers;
CREATE POLICY "Authenticated users can view labourers" ON public.labourers FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "Authenticated users can insert labourers" ON public.labourers;
CREATE POLICY "Authenticated users can insert labourers" ON public.labourers FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can update labourers" ON public.labourers;
CREATE POLICY "Authenticated users can update labourers" ON public.labourers FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can delete labourers" ON public.labourers;
CREATE POLICY "Authenticated users can delete labourers" ON public.labourers FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can view work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can view work categories" ON public.work_categories FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "Authenticated users can insert work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can insert work categories" ON public.work_categories FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can update work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can update work categories" ON public.work_categories FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can delete work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can delete work categories" ON public.work_categories FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can view attendance" ON public.attendance;
CREATE POLICY "Authenticated users can view attendance" ON public.attendance FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "Authenticated users can insert attendance" ON public.attendance;
CREATE POLICY "Authenticated users can insert attendance" ON public.attendance FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can update attendance" ON public.attendance;
CREATE POLICY "Authenticated users can update attendance" ON public.attendance FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can delete attendance" ON public.attendance;
CREATE POLICY "Authenticated users can delete attendance" ON public.attendance FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can view salary payments" ON public.salary_payments;
DROP POLICY IF EXISTS "Admins can view salary payments" ON public.salary_payments;
CREATE POLICY "Admins can view salary payments" ON public.salary_payments FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Authenticated users can insert salary payments" ON public.salary_payments;
DROP POLICY IF EXISTS "Admins can insert salary payments" ON public.salary_payments;
CREATE POLICY "Admins can insert salary payments" ON public.salary_payments FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Authenticated users can update salary payments" ON public.salary_payments;
DROP POLICY IF EXISTS "Admins can update salary payments" ON public.salary_payments;
CREATE POLICY "Admins can update salary payments" ON public.salary_payments FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Authenticated users can delete salary payments" ON public.salary_payments;
DROP POLICY IF EXISTS "Admins can delete salary payments" ON public.salary_payments;
CREATE POLICY "Admins can delete salary payments" ON public.salary_payments FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can view salary payment screenshots" ON storage.objects;
CREATE POLICY "Admins can view salary payment screenshots" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'salary-payment-screenshots' AND public.is_admin());
DROP POLICY IF EXISTS "Admins can upload salary payment screenshots" ON storage.objects;
CREATE POLICY "Admins can upload salary payment screenshots" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'salary-payment-screenshots'
    AND public.is_admin()
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );
DROP POLICY IF EXISTS "Admins can delete salary payment screenshots" ON storage.objects;
CREATE POLICY "Admins can delete salary payment screenshots" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'salary-payment-screenshots' AND public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can view labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can view labour advances" ON public.labour_advances FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "Authenticated users can insert labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can insert labour advances" ON public.labour_advances FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can update labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can update labour advances" ON public.labour_advances FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can delete labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can delete labour advances" ON public.labour_advances FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

-- 9. Seed Default Work Categories
INSERT INTO public.work_categories (name, description, is_default, is_active)
VALUES
  ('Cardamom Harvesting', 'Picking ripe cardamom capsules across plantation blocks', TRUE, TRUE),
  ('Weed Removal', 'Manual weeding and clearing undergrowth around cardamom clumps', TRUE, TRUE),
  ('Fertilizer Application', 'Applying organic manure, compost, or NPK fertilizers', TRUE, TRUE),
  ('Pesticide Application', 'Spraying fungicides or pest control treatments', TRUE, TRUE),
  ('Plant Maintenance', 'Trashing, pruning dried leaves, tillering, and mulching', TRUE, TRUE),
  ('Cleaning', 'Clearing drainage channels, pathways, and drying yard maintenance', TRUE, TRUE),
  ('Shade Tree Maintenance', 'Lopping and regulating overhead shade trees in the estate', TRUE, TRUE),
  ('Other Work', 'General plantation support and miscellaneous estate tasks', TRUE, TRUE)
ON CONFLICT (name) DO NOTHING;
