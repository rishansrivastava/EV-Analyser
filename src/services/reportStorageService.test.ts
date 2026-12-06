import { describe, expect, it, vi } from 'vitest';
import { solveChassisLoadDistribution } from '../physics/calculator';
import type { ChassisParameters, ComponentLoad } from '../types/chassis';
import type { ReportRow } from '../types/database';
import { createChassisAnalysisCSVBlob } from '../utils/csvExport';
import { createChassisReportPDFBlob, generateChassisReportPDFBytes } from '../utils/pdfExport';
import {
  CachedSignedReportUrl,
  createStoredReportSignedUrl,
  deleteStoredReportAndRecord,
  downloadStoredReportFile,
  DuplicateUploadError,
  getFreshStoredReportSignedUrl,
  isSignedUrlExpired,
  REPORT_STORAGE_BUCKET,
  ReportStorageClient,
  UnauthorizedReportAccessError,
  uploadAndSaveReportFile,
} from './reportStorageService';

const SAMPLE_CHASSIS: ChassisParameters = {
  length: 4200,
  width: 1900,
  wheelbase: 2650,
  trackF: 1580,
  trackR: 1580,
  ohF: 850,
  ohR: 700,
};

const SAMPLE_COMPONENTS: ComponentLoad[] = [
  { id: 'c1', name: 'Battery Pack', mass: 320, x: 1325, y: 0, color: '#00e3fd' },
  { id: 'c2', name: 'Front Drive Unit', mass: 85, x: 250, y: 0, color: '#3b82f6' },
];

const SAMPLE_RESULTS = solveChassisLoadDistribution(SAMPLE_CHASSIS, SAMPLE_COMPONENTS);

function createMockSupabaseForReportStorage(options: {
  authUserId?: string | null;
  projectOwnerId?: string;
  uploadError?: { message: string } | null;
  reportInsertError?: { message: string } | null;
  downloadBlob?: Blob;
  signedUrl?: string;
  removeError?: { statusCode?: string; message: string } | null;
  reportDeleteError?: { message: string } | null;
}) {
  const {
    authUserId = 'user-111',
    projectOwnerId = 'user-111',
    uploadError = null,
    reportInsertError = null,
    downloadBlob = new Blob(['mock-report-bytes'], { type: 'application/pdf' }),
    signedUrl = 'https://example.supabase.co/storage/v1/object/sign/emotion-reports/token',
    removeError = null,
    reportDeleteError = null,
  } = options;

  const uploadMock = vi.fn().mockResolvedValue({
    data: uploadError ? null : { path: 'uploaded' },
    error: uploadError,
  });
  const downloadMock = vi.fn().mockResolvedValue({
    data: downloadBlob,
    error: null,
  });
  const createSignedUrlMock = vi.fn().mockResolvedValue({
    data: { signedUrl },
    error: null,
  });
  const removeMock = vi.fn().mockResolvedValue({
    data: [],
    error: removeError,
  });

  const storageFromMock = vi.fn().mockReturnValue({
    upload: uploadMock,
    download: downloadMock,
    createSignedUrl: createSignedUrlMock,
    remove: removeMock,
  });

  const insertedReports: Record<string, unknown>[] = [];

  const fromMock = vi.fn((table: string) => {
    if (table === 'projects') {
      return {
        select: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({
              data: projectOwnerId ? { id: 'proj-1', user_id: projectOwnerId } : null,
              error: projectOwnerId ? null : { message: 'Not found' },
            }),
          }),
        }),
      };
    }

    if (table === 'simulation_results') {
      return {
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: 'sim-1' },
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === 'reports') {
      return {
        insert: (payload: Record<string, unknown>) => {
          insertedReports.push(payload);
          const createdRow: ReportRow = {
            id: 'rep-1',
            project_id: String(payload.project_id),
            simulation_result_id: (payload.simulation_result_id as string | null) ?? null,
            report_code: String(payload.report_code),
            title: String(payload.title),
            export_format: payload.export_format as ReportRow['export_format'],
            prepared_by: (payload.prepared_by as string | null) ?? null,
            reviewed_by: (payload.reviewed_by as string | null) ?? null,
            snapshot_json: (payload.snapshot_json as Record<string, unknown>) ?? {},
            storage_path: (payload.storage_path as string | null) ?? null,
            file_name: (payload.file_name as string | null) ?? null,
            file_size: (payload.file_size as number | null) ?? null,
            mime_type: (payload.mime_type as ReportRow['mime_type']) ?? null,
            storage_bucket: (payload.storage_bucket as string | null) ?? null,
            created_at: '2026-12-07T01:30:00.000Z',
          };
          return {
            select: () => ({
              single: vi.fn().mockResolvedValue({
                data: reportInsertError ? null : createdRow,
                error: reportInsertError,
              }),
            }),
          };
        },
        delete: () => ({
          eq: vi.fn().mockResolvedValue({ error: reportDeleteError }),
        }),
      };
    }

    throw new Error(`Unexpected table ${table}`);
  });

  const client = {
    auth: {
      getUser: vi.fn().mockResolvedValue(
        authUserId
          ? { data: { user: { id: authUserId } }, error: null }
          : { data: { user: null }, error: { message: 'Session expired' } },
      ),
    },
    from: fromMock,
    storage: {
      from: storageFromMock,
    },
  } as unknown as ReportStorageClient;

  return {
    client,
    uploadMock,
    downloadMock,
    createSignedUrlMock,
    removeMock,
    storageFromMock,
    insertedReports,
  };
}

describe('PDF and CSV report Blob generation', () => {
  it('generates valid multi-section PDF bytes and application/pdf Blob', () => {
    const pdfInput = {
      projectName: 'E-Motion Prototype',
      reportCode: 'EM-CAE-2650-405',
      title: 'E-Motion Prototype — Load Distribution Report',
      preparedBy: 'A. Engineer',
      timestamp: '2026-12-07T01:30:00.000Z',
      chassis: SAMPLE_CHASSIS,
      components: SAMPLE_COMPONENTS,
      results: SAMPLE_RESULTS,
    };
    const bytes = generateChassisReportPDFBytes(pdfInput);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded.startsWith('%PDF-1.4')).toBe(true);
    expect(decoded.includes('%%EOF')).toBe(true);
    expect(decoded.includes('Battery Pack')).toBe(true);

    const blob = createChassisReportPDFBlob(pdfInput);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBe(bytes.byteLength);
  });

  it('generates valid CSV Blob containing BOM and vehicle mass data', async () => {
    const csvBlob = createChassisAnalysisCSVBlob(SAMPLE_CHASSIS, SAMPLE_COMPONENTS, SAMPLE_RESULTS);
    expect(csvBlob.type).toContain('text/csv');
    expect(csvBlob.size).toBeGreaterThan(200);
    const text = await csvBlob.text();
    expect(text).toContain('Battery Pack');
    expect(text).toContain('405.00');
  });
});

describe('reportStorageService upload, association, download, security & deletion', () => {
  it('uploads PDF report to private user-scoped path and associates report metadata', async () => {
    const pdfBlob = createChassisReportPDFBlob({
      projectName: 'Alpha EV',
      reportCode: 'EM-CAE-01',
      title: 'Alpha EV Report',
      chassis: SAMPLE_CHASSIS,
      components: SAMPLE_COMPONENTS,
      results: SAMPLE_RESULTS,
    });

    const mock = createMockSupabaseForReportStorage({ authUserId: 'user-111', projectOwnerId: 'user-111' });

    const { report, createdSimulationResult } = await uploadAndSaveReportFile(
      {
        projectId: 'proj-1',
        reportCode: 'EM-CAE-01',
        title: 'Alpha EV Report',
        exportFormat: 'pdf_print',
        preparedBy: 'Engineer A',
        chassis: SAMPLE_CHASSIS,
        components: SAMPLE_COMPONENTS,
        results: SAMPLE_RESULTS,
        fileBlob: pdfBlob,
        fileName: 'em_cae_01.pdf',
        mimeType: 'application/pdf',
      },
      mock.client,
    );

    expect(mock.storageFromMock).toHaveBeenCalledWith(REPORT_STORAGE_BUCKET);
    expect(mock.uploadMock).toHaveBeenCalledWith(
      'user-111/proj-1/em_cae_01.pdf',
      pdfBlob,
      { contentType: 'application/pdf', upsert: false },
    );
    expect(createdSimulationResult?.id).toBe('sim-1');
    expect(report.storage_path).toBe('user-111/proj-1/em_cae_01.pdf');
    expect(report.file_name).toBe('em_cae_01.pdf');
    expect(report.file_size).toBe(pdfBlob.size);
    expect(report.mime_type).toBe('application/pdf');
    expect(report.storage_bucket).toBe(REPORT_STORAGE_BUCKET);
  });

  it('normalizes charset MIME type on CSV upload and saves text/csv metadata', async () => {
    const csvBlob = createChassisAnalysisCSVBlob(SAMPLE_CHASSIS, SAMPLE_COMPONENTS, SAMPLE_RESULTS);
    const mock = createMockSupabaseForReportStorage({ authUserId: 'user-111', projectOwnerId: 'user-111' });

    const { report } = await uploadAndSaveReportFile(
      {
        projectId: 'proj-1',
        simulationResultId: 'existing-sim-9',
        reportCode: 'EM-CAE-02',
        title: 'Alpha CSV',
        exportFormat: 'csv',
        chassis: SAMPLE_CHASSIS,
        components: SAMPLE_COMPONENTS,
        results: SAMPLE_RESULTS,
        fileBlob: csvBlob,
        fileName: 'em_cae_02.csv',
      },
      mock.client,
    );

    expect(mock.uploadMock).toHaveBeenCalledWith(
      'user-111/proj-1/em_cae_02.csv',
      csvBlob,
      { contentType: 'text/csv', upsert: false },
    );
    expect(report.mime_type).toBe('text/csv');
    expect(report.simulation_result_id).toBe('existing-sim-9');
  });

  it('supports authenticated download and short-lived signed URLs for owned reports', async () => {
    const expectedBlob = new Blob(['%PDF-1.4\n'], { type: 'application/pdf' });
    const mock = createMockSupabaseForReportStorage({
      authUserId: 'user-111',
      downloadBlob: expectedBlob,
      signedUrl: 'https://signed.example.com/file.pdf?token=abc',
    });

    const ownedReport: ReportRow = {
      id: 'rep-1',
      project_id: 'proj-1',
      simulation_result_id: 'sim-1',
      report_code: 'EM-1',
      title: 'Test',
      export_format: 'pdf_print',
      prepared_by: null,
      reviewed_by: null,
      snapshot_json: {},
      storage_path: 'user-111/proj-1/report.pdf',
      file_name: 'report.pdf',
      file_size: 10,
      mime_type: 'application/pdf',
      storage_bucket: REPORT_STORAGE_BUCKET,
      created_at: '2026-12-07T01:30:00.000Z',
    };

    const downloaded = await downloadStoredReportFile(ownedReport, mock.client);
    expect(mock.downloadMock).toHaveBeenCalledWith('user-111/proj-1/report.pdf');
    expect(downloaded.fileName).toBe('report.pdf');
    expect(downloaded.blob).toBe(expectedBlob);

    const url = await createStoredReportSignedUrl(ownedReport, 9999, mock.client);
    expect(mock.createSignedUrlMock).toHaveBeenCalledWith('user-111/proj-1/report.pdf', 300);
    expect(url).toContain('token=abc');
  });

  it('rejects unauthorized access to non-owned projects and foreign user storage paths', async () => {
    const mockDifferentOwner = createMockSupabaseForReportStorage({
      authUserId: 'user-111',
      projectOwnerId: 'other-user-999',
    });

    const csvBlob = createChassisAnalysisCSVBlob(SAMPLE_CHASSIS, SAMPLE_COMPONENTS, SAMPLE_RESULTS);
    await expect(
      uploadAndSaveReportFile(
        {
          projectId: 'proj-1',
          reportCode: 'EM-X',
          title: 'Forbidden',
          exportFormat: 'csv',
          chassis: SAMPLE_CHASSIS,
          components: SAMPLE_COMPONENTS,
          results: SAMPLE_RESULTS,
          fileBlob: csvBlob,
          fileName: 'forbidden.csv',
        },
        mockDifferentOwner.client,
      ),
    ).rejects.toThrow(UnauthorizedReportAccessError);
    expect(mockDifferentOwner.uploadMock).not.toHaveBeenCalled();

    const foreignReport = {
      id: 'rep-foreign',
      project_id: 'proj-foreign',
      storage_bucket: REPORT_STORAGE_BUCKET,
      storage_path: 'other-user-999/proj-foreign/secret.pdf',
      file_name: 'secret.pdf',
      report_code: 'EM-SEC',
      export_format: 'pdf_print' as const,
    };

    await expect(
      downloadStoredReportFile(foreignReport, mockDifferentOwner.client),
    ).rejects.toThrow(UnauthorizedReportAccessError);
    await expect(
      createStoredReportSignedUrl(foreignReport, 60, mockDifferentOwner.client),
    ).rejects.toThrow(UnauthorizedReportAccessError);
    await expect(
      deleteStoredReportAndRecord(foreignReport, mockDifferentOwner.client),
    ).rejects.toThrow(UnauthorizedReportAccessError);
  });

  it('deletes both cloud Storage object and database record for owner', async () => {
    const mock = createMockSupabaseForReportStorage({ authUserId: 'user-111' });

    await deleteStoredReportAndRecord(
      {
        id: 'rep-del',
        project_id: 'proj-1',
        storage_bucket: REPORT_STORAGE_BUCKET,
        storage_path: 'user-111/proj-1/old.csv',
      },
      mock.client,
    );

    expect(mock.removeMock).toHaveBeenCalledWith(['user-111/proj-1/old.csv']);
  });

  it('handles Storage upload failure cleanly and rolls back Storage object on DB insert failure', async () => {
    const csvBlob = createChassisAnalysisCSVBlob(SAMPLE_CHASSIS, SAMPLE_COMPONENTS, SAMPLE_RESULTS);

    // 1. Storage upload fails -> no DB row created
    const uploadFailMock = createMockSupabaseForReportStorage({
      authUserId: 'user-111',
      projectOwnerId: 'user-111',
      uploadError: { message: 'Network timeout during upload' },
    });
    await expect(
      uploadAndSaveReportFile(
        {
          projectId: 'proj-1',
          reportCode: 'EM-ERR1',
          title: 'Upload Error Test',
          exportFormat: 'csv',
          chassis: SAMPLE_CHASSIS,
          components: SAMPLE_COMPONENTS,
          results: SAMPLE_RESULTS,
          fileBlob: csvBlob,
          fileName: 'err1.csv',
        },
        uploadFailMock.client,
      ),
    ).rejects.toThrow('Network timeout during upload');
    expect(uploadFailMock.insertedReports).toHaveLength(0);

    // 2. Storage upload succeeds, DB insert fails -> uploaded Storage object is rolled back
    const dbFailMock = createMockSupabaseForReportStorage({
      authUserId: 'user-111',
      projectOwnerId: 'user-111',
      reportInsertError: { message: 'RLS constraint violation' },
    });
    await expect(
      uploadAndSaveReportFile(
        {
          projectId: 'proj-1',
          simulationResultId: 'sim-1',
          reportCode: 'EM-ERR2',
          title: 'DB Rollback Test',
          exportFormat: 'csv',
          chassis: SAMPLE_CHASSIS,
          components: SAMPLE_COMPONENTS,
          results: SAMPLE_RESULTS,
          fileBlob: csvBlob,
          fileName: 'rollback.csv',
        },
        dbFailMock.client,
      ),
    ).rejects.toThrow('RLS constraint violation');
    expect(dbFailMock.removeMock).toHaveBeenCalledWith(['user-111/proj-1/rollback.csv']);
  });

  it('prevents duplicate concurrent uploads for the same report key', async () => {
    const csvBlob = createChassisAnalysisCSVBlob(SAMPLE_CHASSIS, SAMPLE_COMPONENTS, SAMPLE_RESULTS);
    let releaseUpload!: () => void;
    const pendingUpload = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });

    const mock = createMockSupabaseForReportStorage({ authUserId: 'user-111', projectOwnerId: 'user-111' });
    mock.uploadMock.mockImplementationOnce(async () => {
      await pendingUpload;
      return { data: { path: 'uploaded' }, error: null };
    });

    const payload = {
      projectId: 'proj-1',
      simulationResultId: 'sim-1',
      reportCode: 'EM-DUP',
      title: 'Duplicate Guard',
      exportFormat: 'csv' as const,
      chassis: SAMPLE_CHASSIS,
      components: SAMPLE_COMPONENTS,
      results: SAMPLE_RESULTS,
      fileBlob: csvBlob,
      fileName: 'dup.csv',
    };

    const firstCall = uploadAndSaveReportFile(payload, mock.client);
    await expect(uploadAndSaveReportFile(payload, mock.client)).rejects.toThrow(DuplicateUploadError);

    releaseUpload();
    const res = await firstCall;
    expect(res.report.id).toBe('rep-1');
    expect(mock.uploadMock).toHaveBeenCalledTimes(1);
  });

  it('downloads stored CSV files with original filename and normalized MIME type', async () => {
    const rawCsvBlob = new Blob(['Header,Value\nMass,405'], { type: 'application/octet-stream' });
    const mock = createMockSupabaseForReportStorage({
      authUserId: 'user-111',
      downloadBlob: rawCsvBlob,
    });

    const csvReport: ReportRow = {
      id: 'rep-csv-1',
      project_id: 'proj-1',
      simulation_result_id: 'sim-1',
      report_code: 'EM-CSV-1',
      title: 'CSV Telemetry Export',
      export_format: 'csv',
      prepared_by: null,
      reviewed_by: null,
      snapshot_json: {},
      storage_path: 'user-111/proj-1/em_csv_1.csv',
      file_name: 'em_csv_1.csv',
      file_size: rawCsvBlob.size,
      mime_type: 'text/csv',
      storage_bucket: REPORT_STORAGE_BUCKET,
      created_at: '2026-12-07T01:30:00.000Z',
    };

    const { blob, fileName } = await downloadStoredReportFile(csvReport, mock.client);
    expect(mock.storageFromMock).toHaveBeenCalledWith(REPORT_STORAGE_BUCKET);
    expect(mock.downloadMock).toHaveBeenCalledWith('user-111/proj-1/em_csv_1.csv');
    expect(fileName).toBe('em_csv_1.csv');
    expect(blob.type).toBe('text/csv');
  });

  it('regenerates fresh signed URLs automatically when cached URLs expire or forceRefresh is set', async () => {
    const mock = createMockSupabaseForReportStorage({
      authUserId: 'user-111',
      signedUrl: 'https://signed.example.com/fresh-1.pdf?token=1',
    });

    mock.createSignedUrlMock
      .mockResolvedValueOnce({
        data: { signedUrl: 'https://signed.example.com/fresh-1.pdf?token=1' },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { signedUrl: 'https://signed.example.com/fresh-2.pdf?token=2' },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { signedUrl: 'https://signed.example.com/fresh-3.pdf?token=3' },
        error: null,
      });

    const cache = new Map<string, CachedSignedReportUrl>();
    const report = {
      id: 'rep-pdf-1',
      storage_bucket: REPORT_STORAGE_BUCKET,
      storage_path: 'user-111/proj-1/em_pdf_1.pdf',
    };

    const t0 = 1_700_000_000_000;
    const first = await getFreshStoredReportSignedUrl(report, cache, 60, {
      client: mock.client,
      nowMs: t0,
    });
    expect(first).toEqual({
      signedUrl: 'https://signed.example.com/fresh-1.pdf?token=1',
      refreshed: true,
    });

    // Within TTL (20s elapsed, 40s left > 10s safety buffer): reuses cached URL
    const second = await getFreshStoredReportSignedUrl(report, cache, 60, {
      client: mock.client,
      nowMs: t0 + 20_000,
    });
    expect(second).toEqual({
      signedUrl: 'https://signed.example.com/fresh-1.pdf?token=1',
      refreshed: false,
    });
    expect(mock.createSignedUrlMock).toHaveBeenCalledTimes(1);

    // Near/past expiry (55s elapsed): generates a fresh signed URL automatically
    expect(isSignedUrlExpired(cache.get(report.id), 10_000, t0 + 55_000)).toBe(true);
    const third = await getFreshStoredReportSignedUrl(report, cache, 60, {
      client: mock.client,
      nowMs: t0 + 55_000,
    });
    expect(third).toEqual({
      signedUrl: 'https://signed.example.com/fresh-2.pdf?token=2',
      refreshed: true,
    });
    expect(mock.createSignedUrlMock).toHaveBeenCalledTimes(2);

    // Explicit forceRefresh ignores still-valid cache and generates a fresh URL
    const fourth = await getFreshStoredReportSignedUrl(report, cache, 60, {
      forceRefresh: true,
      client: mock.client,
      nowMs: t0 + 60_000,
    });
    expect(fourth).toEqual({
      signedUrl: 'https://signed.example.com/fresh-3.pdf?token=3',
      refreshed: true,
    });
    expect(mock.createSignedUrlMock).toHaveBeenCalledTimes(3);
  });
});
