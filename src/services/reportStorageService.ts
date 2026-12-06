import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { validateChassisParameters, validateComponentMatrix } from '../physics/validator';
import type { CalculationResults, ChassisParameters, ComponentLoad } from '../types/chassis';
import type {
  Database,
  ReportMimeType,
  ReportRow,
  SimulationResultRow,
} from '../types/database';

export type ReportStorageClient = SupabaseClient<Database>;

export const REPORT_STORAGE_BUCKET = 'emotion-reports';
export const MAX_REPORT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MiB

export class DuplicateUploadError extends Error {
  constructor(message = 'An upload for this report is already in progress.') {
    super(message);
    this.name = 'DuplicateUploadError';
  }
}

export class UnauthorizedReportAccessError extends Error {
  constructor(message = 'Unauthorized: You do not have access to this report.') {
    super(message);
    this.name = 'UnauthorizedReportAccessError';
  }
}

export interface UploadReportParams {
  projectId: string;
  simulationResultId?: string | null;
  reportCode: string;
  title: string;
  exportFormat: 'csv' | 'pdf_print';
  preparedBy?: string | null;
  reviewedBy?: string | null;
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  fileBlob: Blob;
  fileName: string;
  mimeType?: string;
  uploadKey?: string;
}

const inFlightReportUploads = new Set<string>();

export function normalizeReportMimeType(rawMime: string | undefined | null): ReportMimeType {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'application/pdf') return 'application/pdf';
  if (base === 'text/csv') return 'text/csv';
  throw new Error(`Unsupported report file type "${rawMime || 'unknown'}". Only PDF and CSV files are allowed.`);
}

export function sanitizeReportFileName(rawName: string, expectedMime: ReportMimeType): string {
  const ext = expectedMime === 'application/pdf' ? '.pdf' : '.csv';
  const stripped = rawName
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/\.(pdf|csv)$/i, '');
  const base = stripped || `emotion_report_${Date.now()}`;
  return `${base.slice(0, 96)}${ext}`;
}

export function buildUserReportStoragePath(
  userId: string,
  projectId: string,
  fileName: string,
): string {
  const safeUser = userId.trim();
  const safeProject = projectId.trim();
  const safeFile = fileName.trim();
  if (!safeUser || safeUser.includes('/') || safeUser.includes('..')) {
    throw new Error('Invalid authenticated user identifier for storage path.');
  }
  if (!safeProject || safeProject.includes('/') || safeProject.includes('..')) {
    throw new Error('Invalid project identifier for storage path.');
  }
  if (!safeFile || safeFile.includes('/') || safeFile.includes('..')) {
    throw new Error('Invalid report file name.');
  }
  return `${safeUser}/${safeProject}/${safeFile}`;
}

export function assertStoragePathOwnership(storagePath: string | null | undefined, userId: string): string {
  if (!storagePath) {
    throw new Error('Report has no associated cloud storage file.');
  }
  if (storagePath.includes('..') || !storagePath.startsWith(`${userId}/`)) {
    throw new UnauthorizedReportAccessError(
      'Unauthorized: Report file path does not belong to the signed-in account.',
    );
  }
  return storagePath;
}

export function formatReportFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return '-';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isMissingStorageMigrationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  const msg = typeof record.message === 'string' ? record.message : '';
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /bucket.*not found/i.test(msg) ||
    /storage_path.*schema cache/i.test(msg) ||
    /column.*storage_path.*does not exist/i.test(msg)
  );
}

function isStorageNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { statusCode?: unknown; status?: unknown; message?: unknown };
  const status = String(record.statusCode ?? record.status ?? '');
  const msg = typeof record.message === 'string' ? record.message : '';
  return status === '404' || /not found/i.test(msg);
}

function getClientOrThrow(client?: ReportStorageClient | null): ReportStorageClient {
  const resolved = client === undefined ? supabase : client;
  if (!resolved) {
    throw new Error('Supabase client is not configured.');
  }
  return resolved;
}

/**
 * Resolves the authenticated user strictly from Supabase Auth session.
 * Never trusts a client-supplied user ID.
 */
async function requireAuthenticatedUserId(client: ReportStorageClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  return data.user.id;
}

async function verifyProjectOwnership(
  client: ReportStorageClient,
  projectId: string,
  userId: string,
): Promise<void> {
  const { data, error } = await client
    .from('projects')
    .select('id, user_id')
    .eq('id', projectId)
    .single();

  if (error || !data || data.user_id !== userId) {
    throw new UnauthorizedReportAccessError(
      'Unauthorized: Project not found or does not belong to the signed-in user.',
    );
  }
}

async function ensureLinkedSimulationResult(
  client: ReportStorageClient,
  params: UploadReportParams,
): Promise<{ linkedSimId: string | null; createdSimulationResult: SimulationResultRow | null }> {
  if (params.simulationResultId) {
    return { linkedSimId: params.simulationResultId, createdSimulationResult: null };
  }

  const chVal = validateChassisParameters(params.chassis);
  const compVal = validateComponentMatrix(params.components);
  if (!chVal.isValid || !compVal.isValid) {
    return { linkedSimId: null, createdSimulationResult: null };
  }

  const { data, error } = await client
    .from('simulation_results')
    .insert({
      project_id: params.projectId,
      solver_mode: 'static_2d_equilibrium',
      total_mass_kg: params.results.totalMassKg,
      total_weight_n: params.results.totalWeightN,
      cg_x_mm: params.results.cg.x,
      cg_y_mm: params.results.cg.y,
      front_force_n: params.results.axleReactions.frontForce,
      rear_force_n: params.results.axleReactions.rearForce,
      front_pct: params.results.axleReactions.frontPct,
      rear_pct: params.results.axleReactions.rearPct,
      fl_n: params.results.wheelLoads.fl,
      fr_n: params.results.wheelLoads.fr,
      rl_n: params.results.wheelLoads.rl,
      rr_n: params.results.wheelLoads.rr,
      fl_pct: params.results.wheelLoads.flPct,
      fr_pct: params.results.wheelLoads.frPct,
      rl_pct: params.results.wheelLoads.rlPct,
      rr_pct: params.results.wheelLoads.rrPct,
      is_equilibrium_valid: params.results.equilibrium.isValid,
      error_force_n: params.results.equilibrium.errorForceN,
      error_pct: params.results.equilibrium.errorPct,
      warning_message: params.results.equilibrium.warningMessage || null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create linked simulation snapshot for report.');
  }

  return { linkedSimId: data.id, createdSimulationResult: data };
}

/**
 * Generates and uploads a PDF/CSV report Blob to private bucket `emotion-reports`
 * under `<user_id>/<project_id>/<file_name>`, then persists its metadata row in
 * `public.reports`. Rolls back the uploaded Storage object if DB insertion fails.
 */
export async function uploadAndSaveReportFile(
  params: UploadReportParams,
  client?: ReportStorageClient | null,
): Promise<{ report: ReportRow; createdSimulationResult: SimulationResultRow | null }> {
  const mimeType = normalizeReportMimeType(params.mimeType || params.fileBlob.type);
  const lockKey =
    params.uploadKey ||
    `${params.projectId}:${params.exportFormat}:${params.reportCode}:${mimeType}`;

  if (inFlightReportUploads.has(lockKey)) {
    throw new DuplicateUploadError();
  }

  inFlightReportUploads.add(lockKey);
  try {
    if (params.fileBlob.size <= 0) {
      throw new Error('Cannot upload an empty report file.');
    }
    if (params.fileBlob.size > MAX_REPORT_FILE_SIZE_BYTES) {
      throw new Error('Report file exceeds the 10 MiB cloud storage limit.');
    }

    const resolved = getClientOrThrow(client);
    const userId = await requireAuthenticatedUserId(resolved);
    await verifyProjectOwnership(resolved, params.projectId, userId);

    const fileName = sanitizeReportFileName(params.fileName, mimeType);
    const storagePath = buildUserReportStoragePath(userId, params.projectId, fileName);

    // 1. Upload binary object first (upsert: false preserves immutability)
    const { error: uploadError } = await resolved.storage
      .from(REPORT_STORAGE_BUCKET)
      .upload(storagePath, params.fileBlob, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      if (isMissingStorageMigrationError(uploadError)) {
        throw new Error(
          'Cloud storage bucket "emotion-reports" is not initialized yet. Run migration 003_report_storage.sql in Supabase.',
        );
      }
      throw new Error(uploadError.message || 'Cloud Storage upload failed.');
    }

    // 2. Persist report record in PostgreSQL; roll back Storage object if DB write fails
    try {
      const { linkedSimId, createdSimulationResult } = await ensureLinkedSimulationResult(
        resolved,
        params,
      );

      const { data: reportRow, error: insertError } = await resolved
        .from('reports')
        .insert({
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
          storage_path: storagePath,
          file_name: fileName,
          file_size: params.fileBlob.size,
          mime_type: mimeType,
          storage_bucket: REPORT_STORAGE_BUCKET,
        })
        .select('*')
        .single();

      if (insertError || !reportRow) {
        throw insertError ?? new Error('Failed to save report metadata record.');
      }

      return { report: reportRow, createdSimulationResult };
    } catch (dbErr) {
      // Compensating cleanup to avoid orphaned Storage objects on partial failure
      try {
        await resolved.storage.from(REPORT_STORAGE_BUCKET).remove([storagePath]);
      } catch {
        // Best-effort cleanup; surface the primary DB failure
      }
      if (isMissingStorageMigrationError(dbErr)) {
        throw new Error(
          'Report storage columns are missing in PostgreSQL. Run migration 003_report_storage.sql in Supabase.',
        );
      }
      if (dbErr instanceof Error) {
        throw dbErr;
      }
      const msg =
        dbErr && typeof dbErr === 'object' && typeof (dbErr as { message?: unknown }).message === 'string'
          ? (dbErr as { message: string }).message
          : 'Failed to associate cloud report record.';
      throw new Error(msg);
    }
  } finally {
    inFlightReportUploads.delete(lockKey);
  }
}

export interface CachedSignedReportUrl {
  url: string;
  expiresAtMs: number;
}

/**
 * Checks whether a cached signed URL is missing or within `safetyBufferMs` of expiration.
 */
export function isSignedUrlExpired(
  entry: CachedSignedReportUrl | undefined | null,
  safetyBufferMs = 10_000,
  nowMs: number = Date.now(),
): boolean {
  if (!entry || !entry.url) return true;
  return nowMs >= entry.expiresAtMs - safetyBufferMs;
}

/**
 * Downloads a private cloud report file through authenticated Supabase Storage access,
 * preserving the stored filename and MIME type for both PDF and CSV files.
 */
export async function downloadStoredReportFile(
  report: Pick<
    ReportRow,
    'storage_bucket' | 'storage_path' | 'file_name' | 'report_code' | 'export_format'
  > & { mime_type?: ReportMimeType | null },
  client?: ReportStorageClient | null,
): Promise<{ blob: Blob; fileName: string }> {
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);
  const safePath = assertStoragePathOwnership(report.storage_path, userId);
  const bucket = report.storage_bucket || REPORT_STORAGE_BUCKET;

  const { data, error } = await resolved.storage.from(bucket).download(safePath);
  if (error || !data) {
    throw new Error(error?.message || 'Failed to download stored report file.');
  }

  const isCsv =
    report.mime_type === 'text/csv' ||
    report.export_format === 'csv' ||
    report.file_name?.toLowerCase().endsWith('.csv');
  const fallbackExt = isCsv ? 'csv' : 'pdf';
  const fileName = report.file_name || `${report.report_code || 'emotion_report'}.${fallbackExt}`;
  const expectedMime = report.mime_type || (isCsv ? 'text/csv' : 'application/pdf');
  const normalizedBlob =
    !data.type || data.type === 'application/octet-stream'
      ? new Blob([data], { type: expectedMime })
      : data;
  return { blob: normalizedBlob, fileName };
}

/**
 * Generates a short-lived signed URL (15s-300s) for viewing a private report file.
 */
export async function createStoredReportSignedUrl(
  report: Pick<ReportRow, 'storage_bucket' | 'storage_path'>,
  expiresInSeconds = 60,
  client?: ReportStorageClient | null,
): Promise<string> {
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);
  const safePath = assertStoragePathOwnership(report.storage_path, userId);
  const bucket = report.storage_bucket || REPORT_STORAGE_BUCKET;
  const safeTtl = Math.max(15, Math.min(300, Math.floor(expiresInSeconds)));

  const { data, error } = await resolved.storage
    .from(bucket)
    .createSignedUrl(safePath, safeTtl);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to generate signed URL for report.');
  }

  return data.signedUrl;
}

/**
 * Returns an active signed URL from `cache` if still valid, or generates and stores
 * a fresh short-lived signed URL whenever absent or expired.
 */
export async function getFreshStoredReportSignedUrl(
  report: Pick<ReportRow, 'id' | 'storage_bucket' | 'storage_path'>,
  cache?: Map<string, CachedSignedReportUrl>,
  expiresInSeconds = 60,
  options: { forceRefresh?: boolean; client?: ReportStorageClient | null; nowMs?: number } = {},
): Promise<{ signedUrl: string; refreshed: boolean }> {
  const safeTtl = Math.max(15, Math.min(300, Math.floor(expiresInSeconds)));
  const nowMs = options.nowMs ?? Date.now();
  const existing = cache?.get(report.id);

  if (!options.forceRefresh && !isSignedUrlExpired(existing, 10_000, nowMs)) {
    return { signedUrl: existing!.url, refreshed: false };
  }

  const signedUrl = await createStoredReportSignedUrl(report, safeTtl, options.client);
  cache?.set(report.id, {
    url: signedUrl,
    expiresAtMs: nowMs + safeTtl * 1000,
  });
  return { signedUrl, refreshed: true };
}

/**
 * Deletes both the private Storage object (if present) and the `public.reports` row.
 */
export async function deleteStoredReportAndRecord(
  report: Pick<ReportRow, 'id' | 'project_id' | 'storage_bucket' | 'storage_path'>,
  client?: ReportStorageClient | null,
): Promise<void> {
  const resolved = getClientOrThrow(client);
  const userId = await requireAuthenticatedUserId(resolved);

  if (report.storage_path) {
    const safePath = assertStoragePathOwnership(report.storage_path, userId);
    const bucket = report.storage_bucket || REPORT_STORAGE_BUCKET;
    const { error: rmError } = await resolved.storage.from(bucket).remove([safePath]);
    if (rmError && !isStorageNotFoundError(rmError)) {
      throw new Error(rmError.message || 'Failed to delete report file from cloud storage.');
    }
  } else {
    await verifyProjectOwnership(resolved, report.project_id, userId);
  }

  const { error: dbError } = await resolved
    .from('reports')
    .delete()
    .eq('id', report.id);

  if (dbError) {
    throw new Error(dbError.message || 'Failed to delete report database record.');
  }
}
