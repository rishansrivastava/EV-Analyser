-- ============================================================================
-- E-MOTION — Phase 1 Initial PostgreSQL Schema, Triggers & Row Level Security
-- Target: Supabase PostgreSQL (Hardened Security Review Revision)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Trigger Functions (Fixed empty search_path + fully qualified objects)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NULLIF(pg_catalog.btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '')
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name);

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_user_email_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    UPDATE public.profiles
    SET email = COALESCE(NEW.email, '')
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

-- Restrict direct execution of internal trigger functions from client roles
REVOKE ALL ON FUNCTION public.handle_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_user_email_sync() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Tables
-- ----------------------------------------------------------------------------

-- 2.1 profiles (1:1 with auth.users; role & email protected from client edits)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  organization text,
  role text NOT NULL DEFAULT 'engineer',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_email_sync();

CREATE INDEX idx_profiles_email ON public.profiles(email);

-- 2.2 projects (N:1 with profiles)
CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  description text,
  is_archived boolean NOT NULL DEFAULT false,
  last_opened_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_projects_user_id ON public.projects(user_id);
CREATE INDEX idx_projects_user_updated ON public.projects(user_id, updated_at DESC);

-- 2.3 chassis_parameters (1:1 with projects; units in mm)
CREATE TABLE public.chassis_parameters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  length_mm double precision NOT NULL CHECK (length_mm > 0),
  width_mm double precision NOT NULL CHECK (width_mm > 0),
  wheelbase_mm double precision NOT NULL CHECK (wheelbase_mm > 0 AND wheelbase_mm <= length_mm),
  track_f_mm double precision NOT NULL CHECK (track_f_mm > 0 AND track_f_mm <= width_mm),
  track_r_mm double precision NOT NULL CHECK (track_r_mm > 0 AND track_r_mm <= width_mm),
  oh_f_mm double precision NOT NULL DEFAULT 0 CHECK (oh_f_mm >= 0),
  oh_r_mm double precision NOT NULL DEFAULT 0 CHECK (oh_r_mm >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_chassis_parameters_updated_at
  BEFORE UPDATE ON public.chassis_parameters
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 2.4 components (N:1 with projects; mass in kg, X/Y in mm)
CREATE TABLE public.components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  mass_kg double precision NOT NULL DEFAULT 0 CHECK (mass_kg >= 0),
  x_mm double precision NOT NULL DEFAULT 0,
  y_mm double precision NOT NULL DEFAULT 0,
  color text NOT NULL DEFAULT '#ff7849',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_components_updated_at
  BEFORE UPDATE ON public.components
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX idx_components_project_order
  ON public.components(project_id, sort_order, created_at);

-- 2.5 simulation_results (Static CalculationResults snapshots; append-only + owner delete)
CREATE TABLE public.simulation_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  solver_mode text NOT NULL DEFAULT 'static_2d_equilibrium',
  total_mass_kg double precision NOT NULL CHECK (total_mass_kg >= 0),
  total_weight_n double precision NOT NULL CHECK (total_weight_n >= 0),
  cg_x_mm double precision NOT NULL,
  cg_y_mm double precision NOT NULL,
  front_force_n double precision NOT NULL,
  rear_force_n double precision NOT NULL,
  front_pct double precision NOT NULL,
  rear_pct double precision NOT NULL,
  fl_n double precision NOT NULL,
  fr_n double precision NOT NULL,
  rl_n double precision NOT NULL,
  rr_n double precision NOT NULL,
  fl_pct double precision NOT NULL,
  fr_pct double precision NOT NULL,
  rl_pct double precision NOT NULL,
  rr_pct double precision NOT NULL,
  is_equilibrium_valid boolean NOT NULL,
  error_force_n double precision NOT NULL CHECK (error_force_n >= 0),
  error_pct double precision NOT NULL CHECK (error_pct >= 0),
  warning_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_simulation_results_project_created
  ON public.simulation_results(project_id, created_at DESC);

-- 2.6 reports (Saved CAE report metadata & frozen snapshot JSON; append-only + owner delete)
CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  simulation_result_id uuid REFERENCES public.simulation_results(id) ON DELETE SET NULL,
  report_code text NOT NULL CHECK (char_length(trim(report_code)) > 0),
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  export_format text NOT NULL CHECK (export_format IN ('csv', 'pdf_print', 'snapshot')),
  prepared_by text,
  reviewed_by text,
  snapshot_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_reports_project_created
  ON public.reports(project_id, created_at DESC);
CREATE INDEX idx_reports_sim_result_id
  ON public.reports(simulation_result_id);

-- ----------------------------------------------------------------------------
-- 3. Least-Privilege SQL Table & Column Grants
-- ----------------------------------------------------------------------------

-- profiles: no client INSERT or DELETE; UPDATE restricted strictly to (full_name, organization)
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (full_name, organization) ON TABLE public.profiles TO authenticated;

-- projects, chassis_parameters, components: full CRUD for authenticated (gated by RLS)
REVOKE ALL ON TABLE public.projects FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO authenticated;

REVOKE ALL ON TABLE public.chassis_parameters FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chassis_parameters TO authenticated;

REVOKE ALL ON TABLE public.components FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.components TO authenticated;

-- simulation_results & reports: append-only (SELECT, INSERT, DELETE; no UPDATE)
REVOKE ALL ON TABLE public.simulation_results FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.simulation_results TO authenticated;

REVOKE ALL ON TABLE public.reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.reports TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chassis_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- profiles (own record SELECT & column-restricted UPDATE only)
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- projects
CREATE POLICY "projects_select_own"
  ON public.projects FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "projects_insert_own"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "projects_update_own"
  ON public.projects FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "projects_delete_own"
  ON public.projects FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- chassis_parameters
CREATE POLICY "chassis_parameters_select_own"
  ON public.chassis_parameters FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = chassis_parameters.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "chassis_parameters_insert_own"
  ON public.chassis_parameters FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = chassis_parameters.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "chassis_parameters_update_own"
  ON public.chassis_parameters FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = chassis_parameters.project_id AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = chassis_parameters.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "chassis_parameters_delete_own"
  ON public.chassis_parameters FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = chassis_parameters.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

-- components
CREATE POLICY "components_select_own"
  ON public.components FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = components.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "components_insert_own"
  ON public.components FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = components.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "components_update_own"
  ON public.components FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = components.project_id AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = components.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "components_delete_own"
  ON public.components FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = components.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

-- simulation_results (append-only + owner read/delete)
CREATE POLICY "simulation_results_select_own"
  ON public.simulation_results FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = simulation_results.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "simulation_results_insert_own"
  ON public.simulation_results FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = simulation_results.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "simulation_results_delete_own"
  ON public.simulation_results FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = simulation_results.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

-- reports (append-only + verified project ownership + simulation_result belongs to same project)
CREATE POLICY "reports_select_own"
  ON public.reports FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = reports.project_id AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "reports_insert_own"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = reports.project_id AND p.user_id = (SELECT auth.uid())
    )
    AND (
      reports.simulation_result_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.simulation_results sr
        WHERE sr.id = reports.simulation_result_id
          AND sr.project_id = reports.project_id
      )
    )
  );

CREATE POLICY "reports_delete_own"
  ON public.reports FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = reports.project_id AND p.user_id = (SELECT auth.uid())
    )
  );
