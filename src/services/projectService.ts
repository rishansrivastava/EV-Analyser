import { supabase } from '../lib/supabase';
import { validateChassisParameters, validateComponentMatrix } from '../physics/validator';
import type { CalculationResults, ChassisParameters, ComponentLoad } from '../types/chassis';
import type {
  ChassisParametersRow,
  ComponentRow,
  ProjectRow,
  ReportRow,
  SimulationResultRow,
} from '../types/database';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | undefined | null): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC-4122 v4 generator
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Ensures every ComponentLoad carries a unique valid UUID for PostgreSQL `uuid` PKs
 * while returning an `idRemap` dictionary so active UI selection stays intact.
 */
export function normalizeComponentsForPersistence(components: ComponentLoad[]): {
  normalized: ComponentLoad[];
  idRemap: Record<string, string>;
} {
  const seen = new Set<string>();
  const idRemap: Record<string, string> = {};

  const normalized = components.map((comp) => {
    let nextId = comp.id;
    if (!isValidUuid(nextId) || seen.has(nextId)) {
      nextId = generateUuid();
      idRemap[comp.id] = nextId;
    }
    seen.add(nextId);
    return {
      ...comp,
      id: nextId,
      name: comp.name.trim() || 'Unnamed Component',
      mass: Number.isFinite(comp.mass) ? Math.max(0, comp.mass) : 0,
      x: Number.isFinite(comp.x) ? comp.x : 0,
      y: Number.isFinite(comp.y) ? comp.y : 0,
      color: comp.color || '#ff7849',
    };
  });

  return { normalized, idRemap };
}

export function mapChassisRowToParams(row: ChassisParametersRow): ChassisParameters {
  return {
    length: row.length_mm,
    width: row.width_mm,
    wheelbase: row.wheelbase_mm,
    trackF: row.track_f_mm,
    trackR: row.track_r_mm,
    ohF: row.oh_f_mm,
    ohR: row.oh_r_mm,
  };
}

export function mapComponentRowToLoad(row: ComponentRow): ComponentLoad {
  return {
    id: row.id,
    name: row.name,
    mass: row.mass_kg,
    x: row.x_mm,
    y: row.y_mm,
    color: row.color || '#ff7849',
  };
}

export interface ProjectBundle {
  project: ProjectRow;
  chassis: ChassisParameters;
  components: ComponentLoad[];
  simulationResults: SimulationResultRow[];
  reports: ReportRow[];
}

function getClient() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  return supabase;
}

export function validateProjectInputsForDatabase(
  chassis: ChassisParameters,
  components: ComponentLoad[]
): string | null {
  const chassisVal = validateChassisParameters(chassis);
  if (!chassisVal.isValid) {
    const firstErr = Object.values(chassisVal.errors)[0];
    return firstErr || 'Invalid chassis geometry parameters.';
  }

  for (const comp of components) {
    if (!comp.name || !comp.name.trim()) {
      return 'Every component must have a non-empty name before saving.';
    }
    if (!Number.isFinite(comp.mass) || comp.mass < 0) {
      return `Component "${comp.name}" has an invalid negative mass.`;
    }
    if (!Number.isFinite(comp.x) || !Number.isFinite(comp.y)) {
      return `Component "${comp.name}" has invalid coordinates.`;
    }
  }

  return null;
}

export async function listUserProjects(
  userId: string,
  includeArchived: boolean = true
): Promise<ProjectRow[]> {
  const client = getClient();
  let query = client
    .from('projects')
    .select('*')
    .eq('user_id', userId)
    .order('is_archived', { ascending: true })
    .order('last_opened_at', { ascending: false })
    .order('updated_at', { ascending: false });

  if (!includeArchived) {
    query = query.eq('is_archived', false);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }
  return data || [];
}

export async function createProjectWithData(params: {
  userId: string;
  name: string;
  description?: string | null;
  chassis: ChassisParameters;
  components: ComponentLoad[];
}): Promise<ProjectBundle> {
  const client = getClient();
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    throw new Error('Project name cannot be empty.');
  }

  const validationError = validateProjectInputsForDatabase(params.chassis, params.components);
  if (validationError) {
    throw new Error(validationError);
  }

  const { normalized } = normalizeComponentsForPersistence(params.components);

  // 1. Insert project row
  const { data: project, error: projErr } = await client
    .from('projects')
    .insert({
      user_id: params.userId,
      name: trimmedName,
      description: params.description?.trim() || null,
    })
    .select('*')
    .single();

  if (projErr || !project) {
    throw new Error(projErr?.message || 'Failed to create project.');
  }

  // 2. Insert 1:1 chassis_parameters (rollback project if failed)
  const { data: chassisRow, error: chErr } = await client
    .from('chassis_parameters')
    .insert({
      project_id: project.id,
      length_mm: params.chassis.length,
      width_mm: params.chassis.width,
      wheelbase_mm: params.chassis.wheelbase,
      track_f_mm: params.chassis.trackF,
      track_r_mm: params.chassis.trackR,
      oh_f_mm: params.chassis.ohF,
      oh_r_mm: params.chassis.ohR,
    })
    .select('*')
    .single();

  if (chErr || !chassisRow) {
    await client.from('projects').delete().eq('id', project.id);
    throw new Error(chErr?.message || 'Failed to initialize chassis parameters.');
  }

  // 3. Insert components (rollback project if failed)
  let savedComponentRows: ComponentRow[] = [];
  if (normalized.length > 0) {
    const { data: compRows, error: compErr } = await client
      .from('components')
      .insert(
        normalized.map((comp, idx) => ({
          id: comp.id,
          project_id: project.id,
          name: comp.name,
          mass_kg: comp.mass,
          x_mm: comp.x,
          y_mm: comp.y,
          color: comp.color || '#ff7849',
          sort_order: idx,
        }))
      )
      .select('*');

    if (compErr) {
      await client.from('projects').delete().eq('id', project.id);
      throw new Error(compErr.message);
    }
    savedComponentRows = compRows || [];
  }

  return {
    project,
    chassis: mapChassisRowToParams(chassisRow),
    components: savedComponentRows
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(mapComponentRowToLoad),
    simulationResults: [],
    reports: [],
  };
}

export async function loadProjectBundle(
  projectId: string,
  fallbackChassis: ChassisParameters
): Promise<ProjectBundle> {
  const client = getClient();

  const [projectRes, chassisRes, componentsRes, simRes, reportsRes] = await Promise.all([
    client.from('projects').select('*').eq('id', projectId).single(),
    client.from('chassis_parameters').select('*').eq('project_id', projectId).maybeSingle(),
    client
      .from('components')
      .select('*')
      .eq('project_id', projectId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('simulation_results')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(20),
    client
      .from('reports')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (projectRes.error || !projectRes.data) {
    throw new Error(projectRes.error?.message || 'Failed to load project.');
  }
  if (chassisRes.error) {
    throw new Error(chassisRes.error.message);
  }
  if (componentsRes.error) {
    throw new Error(componentsRes.error.message);
  }
  if (simRes.error) {
    throw new Error(simRes.error.message);
  }
  if (reportsRes.error) {
    throw new Error(reportsRes.error.message);
  }

  // Update last_opened_at timestamp quietly
  void client
    .from('projects')
    .update({ last_opened_at: new Date().toISOString() })
    .eq('id', projectId);

  return {
    project: projectRes.data,
    chassis: chassisRes.data ? mapChassisRowToParams(chassisRes.data) : fallbackChassis,
    components: (componentsRes.data || []).map(mapComponentRowToLoad),
    simulationResults: simRes.data || [],
    reports: reportsRes.data || [],
  };
}

export async function updateProjectMetadata(
  projectId: string,
  updates: {
    name?: string;
    description?: string | null;
    is_archived?: boolean;
  }
): Promise<ProjectRow> {
  const client = getClient();
  const payload: { name?: string; description?: string | null; is_archived?: boolean } = {};

  if (updates.name !== undefined) {
    const trimmed = updates.name.trim();
    if (!trimmed) {
      throw new Error('Project name cannot be empty.');
    }
    payload.name = trimmed;
  }
  if (updates.description !== undefined) {
    payload.description = updates.description?.trim() || null;
  }
  if (updates.is_archived !== undefined) {
    payload.is_archived = updates.is_archived;
  }

  const { data, error } = await client
    .from('projects')
    .update(payload)
    .eq('id', projectId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to update project.');
  }
  return data;
}

export async function deleteProjectById(projectId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.from('projects').delete().eq('id', projectId);
  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Safely persists chassis parameters and component list without data loss:
 * 1. Validates chassis & components before writing.
 * 2. Upserts `chassis_parameters` (1:1).
 * 3. Upserts new/updated `components` FIRST before deleting removed IDs.
 */
export async function saveProjectInputs(
  projectId: string,
  chassis: ChassisParameters,
  components: ComponentLoad[]
): Promise<{
  chassis: ChassisParameters;
  components: ComponentLoad[];
  idRemap: Record<string, string>;
  projectUpdatedAt: string;
}> {
  const client = getClient();
  const validationError = validateProjectInputsForDatabase(chassis, components);
  if (validationError) {
    throw new Error(validationError);
  }

  const { normalized, idRemap } = normalizeComponentsForPersistence(components);

  // 1. Upsert chassis_parameters (unique project_id)
  const { data: chassisRow, error: chErr } = await client
    .from('chassis_parameters')
    .upsert(
      {
        project_id: projectId,
        length_mm: chassis.length,
        width_mm: chassis.width,
        wheelbase_mm: chassis.wheelbase,
        track_f_mm: chassis.trackF,
        track_r_mm: chassis.trackR,
        oh_f_mm: chassis.ohF,
        oh_r_mm: chassis.ohR,
      },
      { onConflict: 'project_id' }
    )
    .select('*')
    .single();

  if (chErr || !chassisRow) {
    throw new Error(chErr?.message || 'Failed to save chassis parameters.');
  }

  // 2. Fetch existing component IDs for safe diffing
  const { data: existingRows, error: fetchErr } = await client
    .from('components')
    .select('id')
    .eq('project_id', projectId);

  if (fetchErr) {
    throw new Error(fetchErr.message);
  }

  // 3. Upsert current components FIRST so no data is lost if write fails
  let savedRows: ComponentRow[] = [];
  if (normalized.length > 0) {
    const { data: upsertedRows, error: upsertErr } = await client
      .from('components')
      .upsert(
        normalized.map((comp, idx) => ({
          id: comp.id,
          project_id: projectId,
          name: comp.name,
          mass_kg: comp.mass,
          x_mm: comp.x,
          y_mm: comp.y,
          color: comp.color || '#ff7849',
          sort_order: idx,
        })),
        { onConflict: 'id' }
      )
      .select('*');

    if (upsertErr) {
      throw new Error(upsertErr.message);
    }
    savedRows = upsertedRows || [];
  }

  // 4. Delete only components that were intentionally removed from the matrix
  const activeIdSet = new Set(normalized.map((c) => c.id));
  const removedIds = (existingRows || [])
    .map((r) => r.id)
    .filter((id) => !activeIdSet.has(id));

  if (removedIds.length > 0) {
    const { error: delErr } = await client
      .from('components')
      .delete()
      .eq('project_id', projectId)
      .in('id', removedIds);

    if (delErr) {
      throw new Error(delErr.message);
    }
  }

  // 5. Touch project updated_at timestamp
  const nowIso = new Date().toISOString();
  await client.from('projects').update({ last_opened_at: nowIso }).eq('id', projectId);

  return {
    chassis: mapChassisRowToParams(chassisRow),
    components: savedRows
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(mapComponentRowToLoad),
    idRemap,
    projectUpdatedAt: nowIso,
  };
}

export async function saveSimulationSnapshot(
  projectId: string,
  chassis: ChassisParameters,
  components: ComponentLoad[],
  results: CalculationResults
): Promise<SimulationResultRow> {
  const client = getClient();

  const chVal = validateChassisParameters(chassis);
  if (!chVal.isValid) {
    throw new Error(Object.values(chVal.errors)[0] || 'Invalid chassis geometry.');
  }
  const compVal = validateComponentMatrix(components);
  if (!compVal.isValid) {
    throw new Error(compVal.error || 'At least one valid component is required to save snapshot.');
  }

  const { data, error } = await client
    .from('simulation_results')
    .insert({
      project_id: projectId,
      solver_mode: 'static_2d_equilibrium',
      total_mass_kg: results.totalMassKg,
      total_weight_n: results.totalWeightN,
      cg_x_mm: results.cg.x,
      cg_y_mm: results.cg.y,
      front_force_n: results.axleReactions.frontForce,
      rear_force_n: results.axleReactions.rearForce,
      front_pct: results.axleReactions.frontPct,
      rear_pct: results.axleReactions.rearPct,
      fl_n: results.wheelLoads.fl,
      fr_n: results.wheelLoads.fr,
      rl_n: results.wheelLoads.rl,
      rr_n: results.wheelLoads.rr,
      fl_pct: results.wheelLoads.flPct,
      fr_pct: results.wheelLoads.frPct,
      rl_pct: results.wheelLoads.rlPct,
      rr_pct: results.wheelLoads.rrPct,
      is_equilibrium_valid: results.equilibrium.isValid,
      error_force_n: results.equilibrium.errorForceN,
      error_pct: results.equilibrium.errorPct,
      warning_message: results.equilibrium.warningMessage || null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to save simulation snapshot.');
  }
  return data;
}

export async function deleteSimulationSnapshot(snapshotId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.from('simulation_results').delete().eq('id', snapshotId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function saveReportRecord(params: {
  projectId: string;
  simulationResultId?: string | null;
  reportCode: string;
  title: string;
  exportFormat: 'csv' | 'pdf_print' | 'snapshot';
  preparedBy?: string | null;
  reviewedBy?: string | null;
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  storagePath?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  mimeType?: 'application/pdf' | 'text/csv' | null;
  storageBucket?: string | null;
}): Promise<{ report: ReportRow; createdSimulationResult: SimulationResultRow | null }> {
  const client = getClient();

  let linkedSimId = params.simulationResultId || null;
  let createdSim: SimulationResultRow | null = null;

  // Ensure a matching simulation snapshot is linked when saving a formal report
  if (!linkedSimId) {
    const chVal = validateChassisParameters(params.chassis);
    const compVal = validateComponentMatrix(params.components);
    if (chVal.isValid && compVal.isValid) {
      createdSim = await saveSimulationSnapshot(
        params.projectId,
        params.chassis,
        params.components,
        params.results
      );
      linkedSimId = createdSim.id;
    }
  }

  const insertPayload: {
    project_id: string;
    simulation_result_id: string | null;
    report_code: string;
    title: string;
    export_format: 'csv' | 'pdf_print' | 'snapshot';
    prepared_by: string | null;
    reviewed_by: string | null;
    snapshot_json: Record<string, unknown>;
    storage_path?: string | null;
    file_name?: string | null;
    file_size?: number | null;
    mime_type?: 'application/pdf' | 'text/csv' | null;
    storage_bucket?: string | null;
  } = {
    project_id: params.projectId,
    simulation_result_id: linkedSimId,
    report_code: params.reportCode.trim() || `EM-CAE-${Date.now()}`,
    title: params.title.trim() || 'EV Chassis Load Distribution Analysis Report',
    export_format: params.exportFormat,
    prepared_by: params.preparedBy?.trim() || null,
    reviewed_by: params.reviewedBy?.trim() || null,
    snapshot_json: {
      chassis: params.chassis,
      components: params.components,
      results: params.results,
    },
  };

  if (params.storagePath) {
    insertPayload.storage_path = params.storagePath;
    insertPayload.file_name = params.fileName ?? null;
    insertPayload.file_size = params.fileSize ?? null;
    insertPayload.mime_type = params.mimeType ?? null;
    insertPayload.storage_bucket = params.storageBucket ?? 'emotion-reports';
  }

  const { data, error } = await client
    .from('reports')
    .insert(insertPayload)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to save report metadata.');
  }

  return { report: data, createdSimulationResult: createdSim };
}

export async function deleteReportRecord(reportId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.from('reports').delete().eq('id', reportId);
  if (error) {
    throw new Error(error.message);
  }
}
