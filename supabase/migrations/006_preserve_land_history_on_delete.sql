-- Preserve attendance and advances when a land is deleted by keeping their name snapshots.
CREATE OR REPLACE FUNCTION public.preserve_land_name_on_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.attendance
  SET land_name = OLD.name
  WHERE land_id = OLD.id
    AND btrim(COALESCE(land_name, '')) = '';

  UPDATE public.labour_advances
  SET land_name = OLD.name
  WHERE land_id = OLD.id
    AND btrim(COALESCE(land_name, '')) = '';

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_preserve_land_name_on_delete ON public.lands;
CREATE TRIGGER trg_preserve_land_name_on_delete
  BEFORE DELETE ON public.lands
  FOR EACH ROW
  EXECUTE FUNCTION public.preserve_land_name_on_delete();

ALTER TABLE public.attendance
  DROP CONSTRAINT IF EXISTS attendance_land_id_fkey;
ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_land_id_fkey
  FOREIGN KEY (land_id) REFERENCES public.lands(id) ON DELETE SET NULL;

ALTER TABLE public.labour_advances
  DROP CONSTRAINT IF EXISTS labour_advances_land_id_fkey;
ALTER TABLE public.labour_advances
  ADD CONSTRAINT labour_advances_land_id_fkey
  FOREIGN KEY (land_id) REFERENCES public.lands(id) ON DELETE SET NULL;
