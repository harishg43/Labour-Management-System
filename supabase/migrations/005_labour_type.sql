-- Add labour classification without changing labour or history records.
ALTER TABLE public.labourers
  ADD COLUMN IF NOT EXISTS labour_type TEXT;

UPDATE public.labourers
SET labour_type = 'Local'
WHERE labour_type IS NULL;

ALTER TABLE public.labourers
  ALTER COLUMN labour_type SET DEFAULT 'Local',
  ALTER COLUMN labour_type SET NOT NULL;

ALTER TABLE public.labourers
  DROP CONSTRAINT IF EXISTS labourers_labour_type_check;
ALTER TABLE public.labourers
  ADD CONSTRAINT labourers_labour_type_check
  CHECK (labour_type IN ('Local', 'Hindi', 'Own Person'));
