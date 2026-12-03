-- Keep payment screenshots private and preserve existing salary payment rows.
ALTER TABLE public.salary_payments
  ADD COLUMN IF NOT EXISTS screenshot_path TEXT;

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

DROP POLICY IF EXISTS "Admins can view salary payment screenshots" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload salary payment screenshots" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete salary payment screenshots" ON storage.objects;

CREATE POLICY "Admins can view salary payment screenshots"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'salary-payment-screenshots'
    AND public.is_admin()
  );

CREATE POLICY "Admins can upload salary payment screenshots"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'salary-payment-screenshots'
    AND public.is_admin()
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

CREATE POLICY "Admins can delete salary payment screenshots"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'salary-payment-screenshots'
    AND public.is_admin()
  );
