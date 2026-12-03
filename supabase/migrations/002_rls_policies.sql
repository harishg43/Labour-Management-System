-- ============================================================================
-- Migration 002: Row Level Security (RLS) Policies
-- ============================================================================

-- Enable RLS on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labourers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labour_advances ENABLE ROW LEVEL SECURITY;

-- Helper functions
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

-- Profiles policies
DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile or admin updates any" ON public.profiles;
CREATE POLICY "Users can update own profile or admin updates any"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- Labourers policies (authenticated estate staff)
DROP POLICY IF EXISTS "Authenticated users can view labourers" ON public.labourers;
CREATE POLICY "Authenticated users can view labourers"
  ON public.labourers FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Authenticated users can insert labourers" ON public.labourers;
CREATE POLICY "Authenticated users can insert labourers"
  ON public.labourers FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update labourers" ON public.labourers;
CREATE POLICY "Authenticated users can update labourers"
  ON public.labourers FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can delete labourers" ON public.labourers;
CREATE POLICY "Authenticated users can delete labourers"
  ON public.labourers FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Work categories policies
DROP POLICY IF EXISTS "Authenticated users can view work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can view work categories"
  ON public.work_categories FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Authenticated users can insert work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can insert work categories"
  ON public.work_categories FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can update work categories"
  ON public.work_categories FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can delete work categories" ON public.work_categories;
CREATE POLICY "Authenticated users can delete work categories"
  ON public.work_categories FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Attendance policies
DROP POLICY IF EXISTS "Authenticated users can view attendance" ON public.attendance;
CREATE POLICY "Authenticated users can view attendance"
  ON public.attendance FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Authenticated users can insert attendance" ON public.attendance;
CREATE POLICY "Authenticated users can insert attendance"
  ON public.attendance FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update attendance" ON public.attendance;
CREATE POLICY "Authenticated users can update attendance"
  ON public.attendance FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can delete attendance" ON public.attendance;
CREATE POLICY "Authenticated users can delete attendance"
  ON public.attendance FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Salary payments policies
DROP POLICY IF EXISTS "Authenticated users can view salary payments" ON public.salary_payments;
CREATE POLICY "Authenticated users can view salary payments"
  ON public.salary_payments FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Authenticated users can insert salary payments" ON public.salary_payments;
CREATE POLICY "Authenticated users can insert salary payments"
  ON public.salary_payments FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update salary payments" ON public.salary_payments;
CREATE POLICY "Authenticated users can update salary payments"
  ON public.salary_payments FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can delete salary payments" ON public.salary_payments;
CREATE POLICY "Authenticated users can delete salary payments"
  ON public.salary_payments FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);

-- Labour advances policies
DROP POLICY IF EXISTS "Authenticated users can view labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can view labour advances"
  ON public.labour_advances FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Authenticated users can insert labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can insert labour advances"
  ON public.labour_advances FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can update labour advances"
  ON public.labour_advances FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can delete labour advances" ON public.labour_advances;
CREATE POLICY "Authenticated users can delete labour advances"
  ON public.labour_advances FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL);
