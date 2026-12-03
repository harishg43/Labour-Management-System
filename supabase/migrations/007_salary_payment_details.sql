-- Add payment details without rewriting existing salary payment records.
ALTER TABLE public.salary_payments
  ADD COLUMN IF NOT EXISTS payment_amount NUMERIC(10, 2)
    GENERATED ALWAYS AS (amount) STORED,
  ADD COLUMN IF NOT EXISTS payment_done_by TEXT,
  ADD COLUMN IF NOT EXISTS other_person_name TEXT;

ALTER TABLE public.salary_payments
  DROP CONSTRAINT IF EXISTS salary_payments_payment_method_check,
  DROP CONSTRAINT IF EXISTS salary_payment_method_check,
  DROP CONSTRAINT IF EXISTS salary_payments_payment_done_by_check,
  DROP CONSTRAINT IF EXISTS salary_payments_other_person_name_check;

-- Legacy method values remain valid only when an existing row is left unchanged.
ALTER TABLE public.salary_payments
  ADD CONSTRAINT salary_payments_payment_method_check
    CHECK (payment_method IN ('GPay', 'Cash', 'UPI', 'Bank', 'Bank Transfer')),
  ADD CONSTRAINT salary_payments_payment_done_by_check
    CHECK (payment_done_by IS NULL OR payment_done_by IN ('Me', 'Owner', 'Other Person')),
  ADD CONSTRAINT salary_payments_other_person_name_check
    CHECK (
      (payment_done_by = 'Other Person' AND NULLIF(BTRIM(other_person_name), '') IS NOT NULL)
      OR (payment_done_by IS DISTINCT FROM 'Other Person' AND other_person_name IS NULL)
    );

CREATE INDEX IF NOT EXISTS idx_salary_payments_done_by_date
  ON public.salary_payments(payment_done_by, payment_date DESC);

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

ALTER TABLE public.salary_payments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  existing_policy RECORD;
BEGIN
  FOR existing_policy IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'salary_payments'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.salary_payments', existing_policy.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "Admins can view salary payments"
  ON public.salary_payments FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can insert salary payments"
  ON public.salary_payments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update salary payments"
  ON public.salary_payments FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete salary payments"
  ON public.salary_payments FOR DELETE
  TO authenticated
  USING (public.is_admin());
