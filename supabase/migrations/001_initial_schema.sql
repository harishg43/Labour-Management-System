-- ============================================================================
-- Migration 001: Initial Schema for Cardamom Labour Management System
-- Tables: profiles, labourers, work_categories, attendance, salary_payments, labour_advances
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

-- 2. Profiles table (extends Supabase auth.users)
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

-- Auto-create profile when a user signs up via Supabase Auth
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

-- 3. Labourers table with auto-generated unique Labour ID (e.g. CL-0001)
CREATE SEQUENCE IF NOT EXISTS public.labour_code_seq START 1 INCREMENT 1;

CREATE TABLE IF NOT EXISTS public.labourers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  labour_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  daily_salary NUMERIC(10, 2) NOT NULL CHECK (daily_salary >= 0),
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
-- Note: daily_salary_snapshot preserves historical salary calculations even if
-- the labourer's current daily_salary is later updated.
-- earned_salary is automatically generated:
--   Present = 100%, Half Day = 50%, Absent = 0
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

-- Enforce salary adjustment permission and snapshot integrity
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
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Bank', 'UPI')),
  notes TEXT NOT NULL DEFAULT '',
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_salary_payments_updated_at ON public.salary_payments;
CREATE TRIGGER trg_salary_payments_updated_at
  BEFORE UPDATE ON public.salary_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_salary_payments_labourer ON public.salary_payments(labourer_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_salary_payments_date ON public.salary_payments(payment_date DESC);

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
