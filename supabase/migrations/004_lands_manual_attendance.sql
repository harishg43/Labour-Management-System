-- Add land tracking and manual attendance while preserving existing records.
CREATE TABLE IF NOT EXISTS public.lands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  area NUMERIC(12, 2) CHECK (area IS NULL OR area >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lands_name ON public.lands(name);
DROP TRIGGER IF EXISTS trg_lands_updated_at ON public.lands;
CREATE TRIGGER trg_lands_updated_at
  BEFORE UPDATE ON public.lands
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.labourers
  ALTER COLUMN mobile DROP NOT NULL,
  ALTER COLUMN mobile SET DEFAULT '',
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';

ALTER TABLE public.attendance
  ALTER COLUMN labourer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS labourer_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS land_id UUID REFERENCES public.lands(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS land_name TEXT NOT NULL DEFAULT '';

UPDATE public.attendance a
SET labourer_name = l.name
FROM public.labourers l
WHERE a.labourer_id = l.id AND a.labourer_name = '';

ALTER TABLE public.attendance
  DROP CONSTRAINT IF EXISTS uq_attendance_labourer_date,
  DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_status_check
  CHECK (status IN ('Present', 'Absent', 'Half Day', 'Leave'));

CREATE INDEX IF NOT EXISTS idx_attendance_land_date ON public.attendance(land_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_name_date ON public.attendance(lower(labourer_name), attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_land_snapshot_date ON public.attendance(lower(land_name), attendance_date DESC);

ALTER TABLE public.salary_payments
  ALTER COLUMN labourer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS labourer_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS week_start DATE,
  ADD COLUMN IF NOT EXISTS week_end DATE;
ALTER TABLE public.salary_payments
  DROP CONSTRAINT IF EXISTS salary_payment_week_range_check;
ALTER TABLE public.salary_payments
  ADD CONSTRAINT salary_payment_week_range_check
  CHECK (week_start IS NULL OR week_end IS NULL OR week_end = week_start + 6);
UPDATE public.salary_payments p
SET labourer_name = l.name
FROM public.labourers l
WHERE p.labourer_id = l.id AND p.labourer_name = '';
CREATE INDEX IF NOT EXISTS idx_salary_payments_week ON public.salary_payments(labourer_id, week_start);

ALTER TABLE public.salary_payments
  DROP CONSTRAINT IF EXISTS salary_payments_payment_method_check;
UPDATE public.salary_payments SET payment_method = 'Bank Transfer' WHERE payment_method = 'Bank';
ALTER TABLE public.salary_payments
  ADD CONSTRAINT salary_payments_payment_method_check
  CHECK (payment_method IN ('Cash', 'UPI', 'Bank Transfer'));

ALTER TABLE public.labour_advances
  ALTER COLUMN labourer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS labourer_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS land_id UUID REFERENCES public.lands(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS land_name TEXT NOT NULL DEFAULT '';
UPDATE public.labour_advances a
SET labourer_name = l.name
FROM public.labourers l
WHERE a.labourer_id = l.id AND a.labourer_name = '';
CREATE INDEX IF NOT EXISTS idx_labour_advances_land_date ON public.labour_advances(land_id, advance_date DESC);

ALTER TABLE public.labour_advances
  DROP CONSTRAINT IF EXISTS labour_advances_payment_method_check;
UPDATE public.labour_advances SET payment_method = 'Bank Transfer' WHERE payment_method = 'Bank';
ALTER TABLE public.labour_advances
  ADD CONSTRAINT labour_advances_payment_method_check
  CHECK (payment_method IN ('Cash', 'UPI', 'Bank Transfer'));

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
  IF NEW.labourer_id IS NULL THEN
    IF btrim(COALESCE(NEW.labourer_name, '')) = '' THEN
      RAISE EXCEPTION 'Labour name is required for manual attendance';
    END IF;
    NEW.salary_adjusted := FALSE;
    RETURN NEW;
  END IF;

  SELECT daily_salary INTO registered_salary
  FROM public.labourers
  WHERE id = NEW.labourer_id;
  IF registered_salary IS NULL THEN
    RAISE EXCEPTION 'Labourer not found';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.daily_salary_snapshot <> registered_salary AND auth.uid() IS NOT NULL THEN
      SELECT (role = 'admin' OR can_adjust_salary) INTO user_can_adjust
      FROM public.profiles WHERE id = auth.uid();
      IF NOT COALESCE(user_can_adjust, FALSE) THEN
        RAISE EXCEPTION 'Permission denied: you do not have permission to adjust daily salary';
      END IF;
    END IF;
    NEW.salary_adjusted := NEW.daily_salary_snapshot <> registered_salary;
  ELSIF NEW.daily_salary_snapshot <> OLD.daily_salary_snapshot THEN
    IF auth.uid() IS NOT NULL THEN
      SELECT (role = 'admin' OR can_adjust_salary) INTO user_can_adjust
      FROM public.profiles WHERE id = auth.uid();
      IF NOT COALESCE(user_can_adjust, FALSE) THEN
        RAISE EXCEPTION 'Permission denied: you do not have permission to adjust daily salary';
      END IF;
    END IF;
    NEW.salary_adjusted := NEW.daily_salary_snapshot <> registered_salary;
  END IF;
  IF NEW.labourer_name = '' THEN
    SELECT name INTO NEW.labourer_name FROM public.labourers WHERE id = NEW.labourer_id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE public.lands ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view lands" ON public.lands;
CREATE POLICY "Authenticated users can view lands" ON public.lands
  FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS "Authenticated users can insert lands" ON public.lands;
CREATE POLICY "Authenticated users can insert lands" ON public.lands
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can update lands" ON public.lands;
CREATE POLICY "Authenticated users can update lands" ON public.lands
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Authenticated users can delete lands" ON public.lands;
CREATE POLICY "Authenticated users can delete lands" ON public.lands
  FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);
