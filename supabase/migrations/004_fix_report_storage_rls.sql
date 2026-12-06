-- ============================================================================
-- E-MOTION — Phase 4 Corrective Migration: Fix Storage RLS Column Qualification
-- Target: Supabase PostgreSQL + Storage (Manual Execution After Review)
--
-- Fixes PostgreSQL name-resolution collision where unqualified `name` inside
-- `EXISTS (SELECT 1 FROM public.projects p ...)` resolved to `public.projects.name`
-- instead of `storage.objects.name`.
-- ============================================================================

DO $$
BEGIN
  DROP POLICY IF EXISTS "emotion_reports_select_own" ON storage.objects;
  DROP POLICY IF EXISTS "emotion_reports_insert_own" ON storage.objects;
  DROP POLICY IF EXISTS "emotion_reports_delete_own" ON storage.objects;
END;
$$;

CREATE POLICY "emotion_reports_select_own"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'emotion-reports'
    AND array_length(storage.foldername(storage.objects.name), 1) = 2
    AND (storage.foldername(storage.objects.name))[1] = (SELECT auth.uid()::text)
    AND (storage.foldername(storage.objects.name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = (
        CASE
          WHEN (storage.foldername(storage.objects.name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (storage.foldername(storage.objects.name))[2]::uuid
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
    AND array_length(storage.foldername(storage.objects.name), 1) = 2
    AND (storage.foldername(storage.objects.name))[1] = (SELECT auth.uid()::text)
    AND (storage.foldername(storage.objects.name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND lower(storage.extension(storage.objects.name)) IN ('pdf', 'csv')
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = (
        CASE
          WHEN (storage.foldername(storage.objects.name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (storage.foldername(storage.objects.name))[2]::uuid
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
    AND array_length(storage.foldername(storage.objects.name), 1) = 2
    AND (storage.foldername(storage.objects.name))[1] = (SELECT auth.uid()::text)
    AND (storage.foldername(storage.objects.name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1
      FROM public.projects p
      WHERE p.id = (
        CASE
          WHEN (storage.foldername(storage.objects.name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (storage.foldername(storage.objects.name))[2]::uuid
          ELSE NULL
        END
      )
      AND p.user_id = (SELECT auth.uid())
    )
  );
