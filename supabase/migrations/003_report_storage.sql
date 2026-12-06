-- ============================================================================
-- E-MOTION — Phase 4: Cloud Report File Storage & Metadata Extension
-- Target: Supabase PostgreSQL + Storage (Manual Execution After Security Review)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend public.reports with Cloud Storage File Metadata
--    (Preserves all existing columns and snapshot_json; does not recreate table)
-- ----------------------------------------------------------------------------
ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS file_name text,
  ADD COLUMN IF NOT EXISTS file_size bigint,
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS storage_bucket text;

DO $$
DECLARE
  v_reports_relid regclass := 'public.reports'::regclass;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = v_reports_relid
      AND conname = 'reports_file_size_nonnegative'
  ) THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_file_size_nonnegative
      CHECK (file_size IS NULL OR file_size >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = v_reports_relid
      AND conname = 'reports_mime_type_allowed'
  ) THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_mime_type_allowed
      CHECK (mime_type IS NULL OR mime_type IN ('application/pdf', 'text/csv'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = v_reports_relid
      AND conname = 'reports_storage_bucket_allowed'
  ) THEN
    ALTER TABLE public.reports
      ADD CONSTRAINT reports_storage_bucket_allowed
      CHECK (storage_bucket IS NULL OR storage_bucket = 'emotion-reports');
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_storage_path
  ON public.reports (storage_path)
  WHERE storage_path IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Private Supabase Storage Bucket: emotion-reports
--    - Private (public = false)
--    - 10 MiB max file size (10485760 bytes)
--    - Restricted strictly to PDF and CSV MIME types
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'emotion-reports',
  'emotion-reports',
  false,
  10485760,
  ARRAY['application/pdf', 'text/csv']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 3. Storage RLS Policies (Strict User + Owned Project Path Enforcement)
--    Required path structure: <user_id>/<project_id>/<file_name>
--      - folder[1] = auth.uid()::text
--      - folder[2] = valid UUID referencing an existing public.projects row
--                    whose user_id = auth.uid()
--    No UPDATE policy is granted; client uploads use upsert: false (immutable).
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  DROP POLICY IF EXISTS "emotion_reports_select_own" ON storage.objects;
  DROP POLICY IF EXISTS "emotion_reports_insert_own" ON storage.objects;
  DROP POLICY IF EXISTS "emotion_reports_update_own" ON storage.objects;
  DROP POLICY IF EXISTS "emotion_reports_delete_own" ON storage.objects;
END;
$$;

CREATE POLICY "emotion_reports_select_own"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'emotion-reports'
    AND array_length(storage.foldername(name), 1) = 2
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = (
        CASE
          WHEN (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (storage.foldername(name))[2]::uuid
          ELSE NULL
        END
      )
      AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "emotion_reports_insert_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'emotion-reports'
    AND array_length(storage.foldername(name), 1) = 2
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND lower(storage.extension(name)) IN ('pdf', 'csv')
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = (
        CASE
          WHEN (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (storage.foldername(name))[2]::uuid
          ELSE NULL
        END
      )
      AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "emotion_reports_delete_own"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'emotion-reports'
    AND array_length(storage.foldername(name), 1) = 2
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = (
        CASE
          WHEN (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (storage.foldername(name))[2]::uuid
          ELSE NULL
        END
      )
      AND p.user_id = (SELECT auth.uid())
    )
  );
