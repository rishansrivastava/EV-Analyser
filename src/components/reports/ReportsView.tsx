import React, { useRef, useState } from 'react';
import { ChassisParameters, ComponentLoad, CalculationResults } from '../../types/chassis';
import type { ReportRow } from '../../types/database';
import {
  createChassisAnalysisCSVBlob,
  downloadChassisAnalysisCSV,
  triggerBlobDownload,
} from '../../utils/csvExport';
import { createChassisReportPDFBlob } from '../../utils/pdfExport';
import {
  CachedSignedReportUrl,
  downloadStoredReportFile,
  formatReportFileSize,
  getFreshStoredReportSignedUrl,
} from '../../services/reportStorageService';
import {
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Play,
  LineChart,
  BookmarkPlus,
  Trash2,
  FileText,
  Eye,
  ExternalLink,
  Loader2,
  UploadCloud,
} from 'lucide-react';

interface ReportsViewProps {
  projectName?: string | null;
  preparedByDefault?: string | null;
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  onNavigateToInputs: () => void;
  onNavigateToSimulation: () => void;
  onNavigateToAnalysis: () => void;
  savedReports?: ReportRow[];
  reportsLoading?: boolean;
  onSaveReport?: (
    format: 'csv' | 'pdf_print' | 'snapshot',
    reportCode: string,
    title: string,
    preparedBy: string,
    fileOptions?: {
      fileBlob: Blob;
      fileName: string;
      mimeType?: 'application/pdf' | 'text/csv';
    }
  ) => Promise<void>;
  onDeleteReport?: (reportId: string) => Promise<void>;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  projectName,
  preparedByDefault,
  chassis,
  components,
  results,
  onNavigateToInputs,
  onNavigateToSimulation,
  onNavigateToAnalysis,
  savedReports = [],
  reportsLoading = false,
  onSaveReport,
  onDeleteReport,
}) => {
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [historyStatus, setHistoryStatus] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [fallbackViewLink, setFallbackViewLink] = useState<{
    reportId: string;
    url: string;
    label: string;
  } | null>(null);
  const [savingReport, setSavingReport] = useState(false);
  const [uploadingFormat, setUploadingFormat] = useState<'csv' | 'pdf_print' | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const uploadLockRef = useRef(false);
  const signedUrlCacheRef = useRef<Map<string, CachedSignedReportUrl>>(new Map());

  const { totalMassKg, totalWeightN, cg, axleReactions, wheelLoads, equilibrium } = results;
  const totalWeightKn = totalWeightN / 1000;
  const frontForceKn = axleReactions.frontForce / 1000;
  const rearForceKn = axleReactions.rearForce / 1000;

  const flKn = wheelLoads.fl / 1000;
  const frKn = wheelLoads.fr / 1000;
  const rlKn = wheelLoads.rl / 1000;
  const rrKn = wheelLoads.rr / 1000;

  const leftSideKn = flKn + rlKn;
  const rightSideKn = frKn + rrKn;
  const leftPct = totalWeightKn > 0 ? (leftSideKn / totalWeightKn) * 100 : 0;
  const rightPct = totalWeightKn > 0 ? (rightSideKn / totalWeightKn) * 100 : 0;

  const currentDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const currentTime = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const reportCode = `EM-CAE-${chassis.wheelbase}-${totalMassKg > 0 ? Math.round(totalMassKg) : '00'}`;
  const reportTitle = `${projectName || 'EV Chassis'} — Load Distribution Analysis Report`;
  const preparedByName = preparedByDefault || 'CAE Analysis Engineer';

  const showTemporarySuccess = (msg: string) => {
    setDownloadSuccess(msg);
    setTimeout(() => setDownloadSuccess(null), 5000);
  };

  const handleExportCSV = async () => {
    if (uploadLockRef.current) return;

    setReportError(null);
    const fileName = `${reportCode.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}_${Date.now()}.csv`;
    let csvBlob: Blob;
    try {
      csvBlob = downloadChassisAnalysisCSV(chassis, components, results, fileName);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Failed to generate local CSV export.');
      return;
    }

    if (!onSaveReport) {
      showTemporarySuccess('CSV Export generated and downloaded locally.');
      return;
    }

    uploadLockRef.current = true;
    setUploadingFormat('csv');
    try {
      await onSaveReport('csv', reportCode, reportTitle, preparedByName, {
        fileBlob: csvBlob,
        fileName,
        mimeType: 'text/csv',
      });
      showTemporarySuccess('CSV exported locally and uploaded to private cloud storage.');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown cloud upload error.';
      setReportError(`CSV downloaded locally, but cloud storage upload failed: ${reason}`);
    } finally {
      uploadLockRef.current = false;
      setUploadingFormat(null);
    }
  };

  const handleExportPDF = async () => {
    if (uploadLockRef.current) return;

    setReportError(null);
    const fileName = `${reportCode.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}_${Date.now()}.pdf`;
    let pdfBlob: Blob;
    try {
      pdfBlob = createChassisReportPDFBlob({
        projectName,
        reportCode,
        title: reportTitle,
        preparedBy: preparedByName,
        chassis,
        components,
        results,
      });
      triggerBlobDownload(pdfBlob, fileName);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Failed to generate local PDF report.');
      return;
    }

    if (!onSaveReport) {
      showTemporarySuccess('PDF report generated and downloaded locally.');
      return;
    }

    uploadLockRef.current = true;
    setUploadingFormat('pdf_print');
    try {
      await onSaveReport('pdf_print', reportCode, reportTitle, preparedByName, {
        fileBlob: pdfBlob,
        fileName,
        mimeType: 'application/pdf',
      });
      showTemporarySuccess('PDF exported locally and uploaded to private cloud storage.');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown cloud upload error.';
      setReportError(`PDF downloaded locally, but cloud storage upload failed: ${reason}`);
    } finally {
      uploadLockRef.current = false;
      setUploadingFormat(null);
    }
  };

  const handlePrintPDF = () => {
    setReportError(null);
    window.print();
  };

  const handleSaveSnapshotReport = async () => {
    if (!onSaveReport || savingReport) return;
    setSavingReport(true);
    setReportError(null);
    try {
      await onSaveReport('snapshot', reportCode, reportTitle, preparedByName);
      showTemporarySuccess('Report metadata and simulation snapshot saved to Supabase.');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Failed to save report snapshot.');
    } finally {
      setSavingReport(false);
    }
  };

  const showTemporaryHistoryStatus = (msg: string) => {
    setHistoryStatus(msg);
    setTimeout(() => setHistoryStatus(null), 5000);
  };

  const extractReportSnapshot = (rep: ReportRow) => {
    const raw = rep.snapshot_json as {
      chassis?: ChassisParameters;
      components?: ComponentLoad[];
      results?: CalculationResults;
    } | null;
    if (raw && raw.chassis && Array.isArray(raw.components) && raw.results) {
      return {
        chassis: raw.chassis,
        components: raw.components,
        results: raw.results,
      };
    }
    return { chassis, components, results };
  };

  const handleDownloadStoredReport = async (rep: ReportRow) => {
    if (downloadingId) return;
    setReportError(null);
    setHistoryError(null);
    setHistoryStatus(null);
    setDownloadingId(rep.id);
    try {
      if (rep.storage_path) {
        const { blob, fileName } = await downloadStoredReportFile(rep);
        triggerBlobDownload(blob, fileName);
        showTemporaryHistoryStatus(`Downloaded "${fileName}" securely from cloud storage.`);
      } else {
        const snap = extractReportSnapshot(rep);
        const safeCode = (rep.report_code || 'emotion_report')
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '_');
        if (rep.export_format === 'csv' || rep.mime_type === 'text/csv') {
          const fileName = rep.file_name || `${safeCode}.csv`;
          const blob = createChassisAnalysisCSVBlob(
            snap.chassis,
            snap.components,
            snap.results,
            rep.created_at,
          );
          triggerBlobDownload(blob, fileName);
          showTemporaryHistoryStatus(`Downloaded "${fileName}" from saved report snapshot.`);
        } else {
          const fileName = rep.file_name || `${safeCode}.pdf`;
          const blob = createChassisReportPDFBlob({
            projectName,
            reportCode: rep.report_code,
            title: rep.title,
            preparedBy: rep.prepared_by || preparedByName,
            timestamp: rep.created_at,
            chassis: snap.chassis,
            components: snap.components,
            results: snap.results,
          });
          triggerBlobDownload(blob, fileName);
          showTemporaryHistoryStatus(`Downloaded "${fileName}" from saved report snapshot.`);
        }
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to download stored report.';
      setHistoryError(message);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleViewStoredReport = async (rep: ReportRow, forceRefresh = false) => {
    if (viewingId) return;
    setReportError(null);
    setHistoryError(null);
    setHistoryStatus(null);
    setFallbackViewLink(null);
    setViewingId(rep.id);

    // Pre-open tab synchronously within user-gesture activation so popup blockers
    // do not drop the new tab after awaiting the fresh signed URL.
    let previewTab: Window | null = null;
    try {
      previewTab = window.open('about:blank', '_blank');
      if (previewTab) {
        previewTab.opener = null;
        try {
          previewTab.document.title = 'Opening CAE Report — E-MOTION';
          previewTab.document.body.innerHTML =
            '<div style="font-family:monospace;padding:24px;background:#0b1120;color:#67e8f9;min-height:100vh;">Opening report preview...</div>';
        } catch {
          // Ignore strict document-write restrictions in embedded WebViews
        }
      }
    } catch {
      previewTab = null;
    }

    try {
      let targetUrl: string;
      let statusLabel: string;

      if (rep.storage_path) {
        const { signedUrl, refreshed } = await getFreshStoredReportSignedUrl(
          rep,
          signedUrlCacheRef.current,
          60,
          { forceRefresh },
        );
        targetUrl = signedUrl;
        statusLabel = refreshed
          ? `Opened "${rep.file_name || rep.report_code}" using a fresh signed URL.`
          : `Opened "${rep.file_name || rep.report_code}" in a new tab.`;
      } else {
        const snap = extractReportSnapshot(rep);
        const blob = createChassisReportPDFBlob({
          projectName,
          reportCode: rep.report_code,
          title: rep.title,
          preparedBy: rep.prepared_by || preparedByName,
          timestamp: rep.created_at,
          chassis: snap.chassis,
          components: snap.components,
          results: snap.results,
        });
        targetUrl = URL.createObjectURL(blob);
        setTimeout(() => URL.revokeObjectURL(targetUrl), 60_000);
        statusLabel = `Opened PDF preview for "${rep.report_code}" from saved report snapshot.`;
      }

      if (previewTab && !previewTab.closed) {
        previewTab.location.replace(targetUrl);
        showTemporaryHistoryStatus(statusLabel);
      } else {
        // Fallback when browser popup blocker or embedded WebView prevents auto-opening
        setFallbackViewLink({
          reportId: rep.id,
          url: targetUrl,
          label: rep.file_name || `${rep.report_code}.pdf`,
        });
        setHistoryStatus(
          'Your browser blocked automatic tab opening. Use the direct link below to view the report.',
        );
      }
    } catch (err) {
      signedUrlCacheRef.current.delete(rep.id);
      if (previewTab && !previewTab.closed) {
        try {
          previewTab.close();
        } catch {
          // Ignore close errors
        }
      }
      const message =
        err instanceof Error ? err.message : 'Failed to open report preview.';
      setHistoryError(message);
    } finally {
      setViewingId(null);
    }
  };

  const renderReportActions = (rep: ReportRow, mobileLayout = false) => {
    const hasCloudFile = Boolean(rep.storage_path);
    const isCsv =
      rep.mime_type === 'text/csv' ||
      rep.export_format === 'csv' ||
      Boolean(rep.file_name?.toLowerCase().endsWith('.csv'));

    return (
      <div
        className={
          mobileLayout
            ? 'flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant/15'
            : 'flex items-center justify-end gap-1.5 whitespace-nowrap'
        }
      >
        <button
          type="button"
          onClick={() => void handleViewStoredReport(rep)}
          disabled={viewingId === rep.id || downloadingId === rep.id}
          title={
            hasCloudFile
              ? 'View report in a new tab via short-lived Supabase signed URL'
              : 'View PDF preview generated from saved report snapshot'
          }
          aria-label={`View report ${rep.report_code}`}
          className={`${
            mobileLayout ? 'flex-1 justify-center px-3 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]'
          } inline-flex items-center gap-1 rounded bg-surface-container-high hover:bg-surface-bright text-secondary-fixed border border-outline-variant/30 font-medium cursor-pointer disabled:opacity-50`}
        >
          {viewingId === rep.id ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Eye className="w-3.5 h-3.5" />
          )}
          <span>{viewingId === rep.id ? 'Opening...' : 'View'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleDownloadStoredReport(rep)}
          disabled={downloadingId === rep.id || viewingId === rep.id}
          title={
            hasCloudFile
              ? `Download stored ${isCsv ? 'CSV' : 'PDF'} from private cloud storage`
              : `Download ${isCsv ? 'CSV' : 'PDF'} generated from saved report snapshot`
          }
          aria-label={`Download report ${rep.report_code}`}
          className={`${
            mobileLayout ? 'flex-1 justify-center px-3 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]'
          } inline-flex items-center gap-1 rounded bg-surface-container-high hover:bg-surface-bright text-cyan-300 border border-outline-variant/30 font-medium cursor-pointer disabled:opacity-50`}
        >
          {downloadingId === rep.id ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>{downloadingId === rep.id ? 'Downloading...' : 'Download'}</span>
        </button>

        {onDeleteReport && (
          <button
            type="button"
            onClick={() => void handleDeleteStoredReport(rep.id)}
            disabled={deletingId === rep.id}
            title="Delete saved report record and cloud file"
            aria-label={`Delete report ${rep.report_code}`}
            className={`${
              mobileLayout ? 'px-2.5 py-1.5 text-xs' : 'px-2 py-1 text-[11px]'
            } inline-flex items-center justify-center gap-1 text-error hover:bg-error-container/50 border border-error/25 rounded cursor-pointer disabled:opacity-50`}
          >
            {deletingId === rep.id ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>{mobileLayout ? 'Delete' : ''}</span>
            {!mobileLayout && <span className="sr-only">Delete</span>}
          </button>
        )}
      </div>
    );
  };

  const handleDeleteStoredReport = async (repId: string) => {
    if (!onDeleteReport || deletingId) return;
    setReportError(null);
    setHistoryError(null);
    setHistoryStatus(null);
    setDeletingId(repId);
    try {
      await onDeleteReport(repId);
      signedUrlCacheRef.current.delete(repId);
      setFallbackViewLink((prev) => (prev?.reportId === repId ? null : prev));
      showTemporaryHistoryStatus('Report and cloud file deleted.');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to delete stored report.';
      setHistoryError(message);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn font-mono">
      {/* ======================================================== */}
      {/* 1. TOP EXPORT CONTROLS (HIDDEN DURING PRINT)             */}
      {/* ======================================================== */}
      <div className="print:hidden flex flex-col xl:flex-row xl:items-center justify-between bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-on-surface">CAE Engineering Report &amp; Documentation</h1>
            <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-secondary-container/20 text-secondary-fixed border border-secondary-container/40">
              OFFICIAL CAE EXPORT
            </span>
          </div>
          <p className="text-xs text-on-surface-variant font-sans mt-1">
            Export complete vehicle load telemetry via CSV data file or generate a printable/PDF formal engineering report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            onClick={onNavigateToInputs}
            title="Return to Project Inputs"
            className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/30 transition-colors cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" /> Inputs
          </button>
          <button
            onClick={onNavigateToSimulation}
            title="Open 3D Simulation View"
            className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/30 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> 3D View
          </button>
          <button
            onClick={onNavigateToAnalysis}
            title="Open Detailed Analysis View"
            className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/30 transition-colors cursor-pointer"
          >
            <LineChart className="w-3.5 h-3.5" /> Analysis
          </button>

          {onSaveReport && (
            <button
              type="button"
              onClick={() => void handleSaveSnapshotReport()}
              disabled={savingReport}
              className="flex items-center gap-1.5 px-4 py-2 bg-surface-container-highest hover:bg-surface-bright text-cyan-300 font-bold rounded-lg border border-outline-variant/40 transition-all cursor-pointer shadow-md disabled:opacity-50"
            >
              <BookmarkPlus className="w-4 h-4" />
              <span>{savingReport ? 'Saving...' : 'Save Report Record'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportCSV()}
            disabled={uploadingFormat !== null}
            className="flex items-center gap-1.5 px-4 py-2 bg-surface-container-highest hover:bg-surface-bright text-secondary-fixed font-bold rounded-lg border border-outline-variant/40 transition-all cursor-pointer shadow-md disabled:opacity-50"
          >
            {uploadingFormat === 'csv' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{uploadingFormat === 'csv' ? 'Uploading CSV...' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportPDF()}
            disabled={uploadingFormat !== null}
            className="flex items-center gap-1.5 px-4 py-2 bg-secondary-container text-on-secondary-container hover:brightness-110 font-bold rounded-lg transition-all cursor-pointer shadow-lg disabled:opacity-50"
          >
            {uploadingFormat === 'pdf_print' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>{uploadingFormat === 'pdf_print' ? 'Uploading PDF...' : 'Export PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintPDF}
            title="Print formatted CAE sheet"
            className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/30 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {/* Cloud Upload Progress Banner */}
      {uploadingFormat && (
        <div className="print:hidden bg-surface-container border border-secondary/40 p-4 rounded-xl flex items-center gap-3 text-secondary-fixed text-xs">
          <UploadCloud className="w-4 h-4 animate-pulse shrink-0" />
          <span>
            Uploading {uploadingFormat === 'pdf_print' ? 'PDF report' : 'CSV dataset'} to private Supabase Storage (`emotion-reports`)...
          </span>
        </div>
      )}

      {/* Report Error Feedback */}
      {reportError && (
        <div className="print:hidden bg-error-container/50 border border-error/50 p-4 rounded-xl flex items-center justify-between text-on-error-container text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-error" />
            <span>{reportError}</span>
          </div>
          <button onClick={() => setReportError(null)} className="cursor-pointer">✕</button>
        </div>
      )}

      {/* Success Feedback Banner */}
      {downloadSuccess && (
        <div className="print:hidden bg-emerald-950/40 border border-emerald-500/50 p-4 rounded-xl flex items-center justify-between text-emerald-400 text-xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{downloadSuccess}</span>
          </div>
          <button onClick={() => setDownloadSuccess(null)} className="text-on-surface-variant hover:text-white cursor-pointer">✕</button>
        </div>
      )}

      {/* Warning Banner if Results Invalid */}
      {!equilibrium.isValid && (
        <div className="bg-error-container/40 border border-error/50 p-4 rounded-xl flex items-start gap-3 text-error text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-sm">Caution: Equilibrium Imbalance / Wheel Lift Detected</div>
            <div className="font-sans mt-0.5">
              {equilibrium.warningMessage || 'Load results cannot be verified under current component configuration.'}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. FORMAL CAE ENGINEERING REPORT DOCUMENT CONTAINER       */}
      {/* ======================================================== */}
      <div className="bg-surface-container-low print:bg-white print:text-black p-8 md:p-12 rounded-xl border border-outline-variant/30 print:border-none shadow-2xl space-y-8 text-on-surface print:shadow-none">
        {/* Document Header */}
        <div className="border-b-2 border-outline-variant/40 print:border-black pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-widest text-secondary-fixed print:text-gray-600 font-bold">
              E-MOTION AUTOMOTIVE ENGINEERING
            </div>
            <h2 className="text-2xl font-bold text-white print:text-black mt-1">
              EV Chassis Load Distribution Analysis Report
            </h2>
            <div className="text-xs text-on-surface-variant print:text-gray-600 mt-1 font-sans">
              Static Newtonian Weight &amp; Reaction Solver • Vehicle Configuration:{' '}
              <strong className="text-on-surface print:text-black font-mono">
                {projectName || 'EV Chassis'}
              </strong>
            </div>
          </div>

          <div className="text-right text-xs text-on-surface-variant print:text-gray-700 space-y-1">
            <div><strong>Date:</strong> {currentDate}</div>
            <div><strong>Time:</strong> {currentTime}</div>
            <div><strong>Report ID:</strong> {reportCode}</div>
          </div>
        </div>

        {/* 1. Executive Summary */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-secondary-fixed print:text-black border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
            1. Executive Summary &amp; Key Performance Indicators
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="bg-surface-container print:bg-gray-100 p-3.5 rounded-lg border border-outline-variant/20 print:border-gray-300">
              <div className="text-on-surface-variant print:text-gray-600 text-[10px]">TOTAL MASS</div>
              <div className="text-lg font-bold text-white print:text-black mt-1">{totalMassKg.toFixed(1)} kg</div>
              <div className="text-[10px] text-secondary-fixed print:text-gray-700">{totalWeightKn.toFixed(3)} kN</div>
            </div>

            <div className="bg-surface-container print:bg-gray-100 p-3.5 rounded-lg border border-outline-variant/20 print:border-gray-300">
              <div className="text-on-surface-variant print:text-gray-600 text-[10px]">CENTER OF GRAVITY</div>
              <div className="text-lg font-bold text-white print:text-black mt-1">X: {Math.round(cg.x)} mm</div>
              <div className="text-[10px] text-secondary-fixed print:text-gray-700">Y: {cg.y >= 0 ? `+${Math.round(cg.y)}` : Math.round(cg.y)} mm</div>
            </div>

            <div className="bg-surface-container print:bg-gray-100 p-3.5 rounded-lg border border-outline-variant/20 print:border-gray-300">
              <div className="text-on-surface-variant print:text-gray-600 text-[10px]">AXLE DISTRIBUTION</div>
              <div className="text-lg font-bold text-white print:text-black mt-1">
                {axleReactions.frontPct.toFixed(1)}% / {axleReactions.rearPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-secondary-fixed print:text-gray-700">{frontForceKn.toFixed(2)} kN F / {rearForceKn.toFixed(2)} kN R</div>
            </div>

            <div className="bg-surface-container print:bg-gray-100 p-3.5 rounded-lg border border-outline-variant/20 print:border-gray-300">
              <div className="text-on-surface-variant print:text-gray-600 text-[10px]">EQUILIBRIUM STATUS</div>
              <div className={`text-base font-bold mt-1 ${equilibrium.isValid ? 'text-emerald-400 print:text-green-800' : 'text-error print:text-red-800'}`}>
                {equilibrium.isValid ? 'VERIFIED (ΣF=0)' : 'UNVERIFIED'}
              </div>
              <div className="text-[10px] text-on-surface-variant print:text-gray-600">Error: {equilibrium.errorPct.toFixed(4)}%</div>
            </div>
          </div>
        </div>

        {/* 2. Chassis Parameters Table */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-secondary-fixed print:text-black border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
            2. Chassis Geometry Specifications
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-container print:bg-gray-100 text-on-surface-variant print:text-black border-b border-outline-variant/20 print:border-gray-300">
                <tr>
                  <th className="py-2 px-3 font-semibold">Parameter</th>
                  <th className="py-2 px-3 font-semibold text-right">Value</th>
                  <th className="py-2 px-3 font-semibold">Unit</th>
                  <th className="py-2 px-3 font-semibold font-sans">Engineering Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15 print:divide-gray-200">
                <tr>
                  <td className="py-2 px-3 font-semibold">Overall Length</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.length}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Total bumper-to-bumper vehicle longitudinal envelope</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-semibold">Overall Width</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.width}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Extreme lateral body / EV chassis envelope</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-semibold">Wheelbase (L)</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.wheelbase}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Front axle centerline (X=0) to rear axle centerline (X=L)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-semibold">Front Track Width (Wf)</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.trackF}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Lateral distance between front wheel contact patch centerlines</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-semibold">Rear Track Width (Wr)</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.trackR}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Lateral distance between rear wheel contact patch centerlines</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-semibold">Front Overhang (ohF)</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.ohF}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Front bumper beam forward of front axle centerline</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-semibold">Rear Overhang (ohR)</td>
                  <td className="py-2 px-3 text-right font-mono">{chassis.ohR}</td>
                  <td className="py-2 px-3">mm</td>
                  <td className="py-2 px-3 font-sans text-on-surface-variant print:text-gray-600">Rear bumper beam rearward of rear axle centerline</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Applied Component Load Matrix Table */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-secondary-fixed print:text-black border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
            3. Applied Component Loads &amp; Mass Matrix
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-container print:bg-gray-100 text-on-surface-variant print:text-black border-b border-outline-variant/20 print:border-gray-300">
                <tr>
                  <th className="py-2 px-3 font-semibold">Component</th>
                  <th className="py-2 px-3 font-semibold text-right">Mass (kg)</th>
                  <th className="py-2 px-3 font-semibold text-right">Weight (N)</th>
                  <th className="py-2 px-3 font-semibold text-right">X from Front Axle (mm)</th>
                  <th className="py-2 px-3 font-semibold text-right">Y from Centerline (mm)</th>
                  <th className="py-2 px-3 font-semibold text-right">Mass Share (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15 print:divide-gray-200">
                {components.map((c) => {
                  const weightN = c.mass * 9.81;
                  const massPct = totalMassKg > 0 ? (c.mass / totalMassKg) * 100 : 0;
                  return (
                    <tr key={c.id}>
                      <td className="py-2 px-3 font-semibold">{c.name}</td>
                      <td className="py-2 px-3 text-right font-mono">{c.mass.toFixed(1)}</td>
                      <td className="py-2 px-3 text-right font-mono">{Math.round(weightN)}</td>
                      <td className="py-2 px-3 text-right font-mono">{c.x}</td>
                      <td className="py-2 px-3 text-right font-mono">{c.y >= 0 ? `+${c.y}` : c.y}</td>
                      <td className="py-2 px-3 text-right font-mono">{massPct.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-surface-container/80 print:bg-gray-100 border-t-2 border-outline-variant/40 print:border-black font-bold">
                <tr>
                  <td className="py-2.5 px-3">TOTAL</td>
                  <td className="py-2.5 px-3 text-right font-mono">{totalMassKg.toFixed(1)} kg</td>
                  <td className="py-2.5 px-3 text-right font-mono">{Math.round(totalWeightN)} N</td>
                  <td className="py-2.5 px-3 text-right font-mono">CG_x: {Math.round(cg.x)} mm</td>
                  <td className="py-2.5 px-3 text-right font-mono">CG_y: {Math.round(cg.y)} mm</td>
                  <td className="py-2.5 px-3 text-right font-mono">100.0%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* 4. Axle Reactions & 4-Corner Wheel Reactions */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-secondary-fixed print:text-black border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
            4. Calculated Static Normal Reactions &amp; Corner Balancing
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Axle Reactions */}
            <div className="bg-surface-container print:bg-gray-50 p-4 rounded-lg border border-outline-variant/20 print:border-gray-300 space-y-2 text-xs">
              <div className="font-bold border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
                Axle Reactions &amp; Longitudinal Distribution
              </div>
              <div className="flex justify-between py-1 border-b border-outline-variant/10">
                <span>Front Axle Force:</span>
                <span className="font-mono font-bold">{frontForceKn.toFixed(3)} kN ({axleReactions.frontPct.toFixed(1)}%)</span>
              </div>
              <div className="flex justify-between py-1 border-b border-outline-variant/10">
                <span>Rear Axle Force:</span>
                <span className="font-mono font-bold">{rearForceKn.toFixed(3)} kN ({axleReactions.rearPct.toFixed(1)}%)</span>
              </div>
              <div className="flex justify-between py-1 text-on-surface-variant print:text-gray-600 text-[11px]">
                <span>Longitudinal CG Ratio:</span>
                <span className="font-mono">{((cg.x / chassis.wheelbase) * 100).toFixed(1)}% of Wheelbase</span>
              </div>
            </div>

            {/* Individual Wheel Reactions */}
            <div className="bg-surface-container print:bg-gray-50 p-4 rounded-lg border border-outline-variant/20 print:border-gray-300 space-y-2 text-xs">
              <div className="font-bold border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
                4-Corner Wheel Normal Reaction Forces
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-surface-container-high print:bg-white p-2 rounded">
                  <span className="text-on-surface-variant print:text-gray-600">FL:</span>{' '}
                  <strong className="font-mono">{flKn.toFixed(2)} kN</strong> ({wheelLoads.flPct.toFixed(1)}%)
                </div>
                <div className="bg-surface-container-high print:bg-white p-2 rounded">
                  <span className="text-on-surface-variant print:text-gray-600">FR:</span>{' '}
                  <strong className="font-mono">{frKn.toFixed(2)} kN</strong> ({wheelLoads.frPct.toFixed(1)}%)
                </div>
                <div className="bg-surface-container-high print:bg-white p-2 rounded">
                  <span className="text-on-surface-variant print:text-gray-600">RL:</span>{' '}
                  <strong className="font-mono">{rlKn.toFixed(2)} kN</strong> ({wheelLoads.rlPct.toFixed(1)}%)
                </div>
                <div className="bg-surface-container-high print:bg-white p-2 rounded">
                  <span className="text-on-surface-variant print:text-gray-600">RR:</span>{' '}
                  <strong className="font-mono">{rrKn.toFixed(2)} kN</strong> ({wheelLoads.rrPct.toFixed(1)}%)
                </div>
              </div>
              <div className="flex justify-between pt-1 text-[11px] text-on-surface-variant print:text-gray-600">
                <span>Lateral Track Split:</span>
                <span className="font-mono">Left: {leftPct.toFixed(1)}% | Right: {rightPct.toFixed(1)}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* 5. Static Assumptions and Methodological Limitations */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-secondary-fixed print:text-black border-b border-outline-variant/20 print:border-gray-300 pb-1.5">
            5. Methodological Scope &amp; Engineering Assumptions
          </h3>
          <div className="bg-surface-container print:bg-gray-50 p-4 rounded-lg border border-outline-variant/20 print:border-gray-300 text-xs font-sans text-on-surface-variant print:text-gray-700 space-y-2 leading-relaxed">
            <p>
              <strong>1. Static Equilibrium Formulation:</strong> Calculations are performed under pure Newtonian 2D static equilibrium (ΣFz = 0, ΣMx = 0, ΣMy = 0) under standard gravitational acceleration of g = 9.81 m/s².
            </p>
            <p>
              <strong>2. Rigid-Body Chassis Assumption:</strong> The EV chassis frame rails, battery housing, and crossmembers are idealized as infinitely rigid structural bodies with zero elastic flexure or torsional deflection.
            </p>
            <p>
              <strong>3. Excluded Dynamic Effects:</strong> This model excludes dynamic longitudinal load transfer occurring under acceleration/braking, lateral load transfer during cornering roll, aerodynamic downforce, suspension spring kinematic compliance, and non-linear tire deformation.
            </p>
          </div>
        </div>

        {/* 6. Document Sign-off and Verification Block */}
        <div className="pt-6 border-t-2 border-outline-variant/30 print:border-black grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
          <div className="space-y-4">
            <div className="text-on-surface-variant print:text-gray-600">PREPARED BY:</div>
            <div className="border-b border-outline-variant/40 print:border-gray-400 pb-1 font-bold">
              {preparedByName}
            </div>
            <div className="text-[10px] text-on-surface-variant print:text-gray-600">E-MOTION Project Team</div>
          </div>

          <div className="space-y-4">
            <div className="text-on-surface-variant print:text-gray-600">REVIEWED BY:</div>
            <div className="border-b border-outline-variant/40 print:border-gray-400 pb-1 font-bold">
              Engineering Faculty Evaluator
            </div>
            <div className="text-[10px] text-on-surface-variant print:text-gray-600">Department of Mechanical Engineering</div>
          </div>

          <div className="space-y-4">
            <div className="text-on-surface-variant print:text-gray-600">ANALYSIS VERIFICATION:</div>
            <div className={`border-b pb-1 font-bold ${equilibrium.isValid ? 'text-emerald-400 print:text-green-800 border-emerald-500/40' : 'text-error print:text-red-800 border-error/40'}`}>
              {equilibrium.isValid ? 'STATUS: VERIFIED & COMPLIANT' : 'STATUS: UNVERIFIED / WARNING'}
            </div>
            <div className="text-[10px] text-on-surface-variant print:text-gray-600">
              Residual Error: {equilibrium.errorPct.toFixed(4)}% | Datum: Front Axle (X=0)
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. SAVED & CLOUD REPORTS HISTORY (HIDDEN DURING PRINT)   */}
      {/* ======================================================== */}
      {onSaveReport && (
        <div className="print:hidden bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Saved &amp; Cloud Reports ({savedReports.length})
              </h3>
              <p className="text-[11px] font-sans text-on-surface-variant mt-0.5">
                Private cloud PDF/CSV reports (`emotion-reports`) and linked simulation snapshots for this project.
              </p>
            </div>
          </div>

          {historyError && (
            <div className="bg-error-container/50 border border-error/50 p-3.5 rounded-lg flex items-center justify-between gap-2 text-on-error-container text-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-error shrink-0" />
                <span>{historyError}</span>
              </div>
              <button
                type="button"
                onClick={() => setHistoryError(null)}
                className="cursor-pointer shrink-0"
                aria-label="Dismiss cloud report error"
              >
                ✕
              </button>
            </div>
          )}

          {historyStatus && (
            <div className="bg-emerald-950/40 border border-emerald-500/50 p-3.5 rounded-lg flex items-center justify-between gap-2 text-emerald-400 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{historyStatus}</span>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStatus(null)}
                className="text-on-surface-variant hover:text-white cursor-pointer shrink-0"
                aria-label="Dismiss cloud report status"
              >
                ✕
              </button>
            </div>
          )}

          {fallbackViewLink && (
            <div className="bg-surface-container border border-secondary/40 p-3.5 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-on-surface">
                Signed access link ready for{' '}
                <span className="font-bold text-secondary-fixed">{fallbackViewLink.label}</span> (valid 60s):
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={fallbackViewLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    const targetRep = savedReports.find((r) => r.id === fallbackViewLink.reportId);
                    const cached = signedUrlCacheRef.current.get(fallbackViewLink.reportId);
                    if (
                      targetRep?.storage_path &&
                      (!cached || Date.now() >= cached.expiresAtMs - 10_000)
                    ) {
                      void handleViewStoredReport(targetRep, true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-secondary-container text-on-secondary-container font-bold hover:brightness-110 transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open PDF in New Tab</span>
                </a>
                <button
                  type="button"
                  onClick={() => setFallbackViewLink(null)}
                  className="px-2 py-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {reportsLoading && savedReports.length === 0 ? (
            <div className="bg-surface-container p-6 rounded-lg border border-outline-variant/20 flex items-center justify-center gap-2 text-secondary-fixed">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading stored reports...</span>
            </div>
          ) : savedReports.length === 0 ? (
            <div className="bg-surface-container p-5 rounded-lg border border-dashed border-outline-variant/40 text-center text-on-surface-variant font-sans">
              No saved reports recorded yet. Click &ldquo;Export PDF&rdquo;, &ldquo;Export CSV&rdquo;, or &ldquo;Save Report Record&rdquo; to generate and store a report.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container text-on-surface-variant border-b border-outline-variant/20">
                    <tr>
                      <th className="py-2 px-3">Report &amp; File</th>
                      <th className="py-2 px-3">Format</th>
                      <th className="py-2 px-3">Size</th>
                      <th className="py-2 px-3">Prepared By</th>
                      <th className="py-2 px-3">Created</th>
                      <th className="py-2 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/15">
                    {savedReports.map((rep) => {
                      const hasCloudFile = Boolean(rep.storage_path);
                      const formatBadge =
                        rep.mime_type === 'application/pdf'
                          ? 'PDF'
                          : rep.mime_type === 'text/csv'
                          ? 'CSV'
                          : rep.export_format === 'pdf_print'
                          ? 'PDF'
                          : rep.export_format;

                      return (
                        <tr key={rep.id} className="hover:bg-surface-container/50">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-secondary-fixed">{rep.report_code}</div>
                            <div className="text-[11px] text-on-surface-variant truncate max-w-[240px]">
                              {rep.file_name ||
                                (hasCloudFile
                                  ? rep.storage_path
                                  : 'Saved report snapshot (local export ready)')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 uppercase">
                            <span className="px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant/30 text-[10px]">
                              {formatBadge}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-on-surface-variant whitespace-nowrap">
                            {hasCloudFile ? formatReportFileSize(rep.file_size) : 'Snapshot'}
                          </td>
                          <td className="py-2.5 px-3 text-on-surface">{rep.prepared_by || '-'}</td>
                          <td className="py-2.5 px-3 text-on-surface-variant whitespace-nowrap">
                            {new Date(rep.created_at).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3">{renderReportActions(rep, false)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {savedReports.map((rep) => {
                  const hasCloudFile = Boolean(rep.storage_path);
                  const formatBadge =
                    rep.mime_type === 'application/pdf'
                      ? 'PDF'
                      : rep.mime_type === 'text/csv'
                      ? 'CSV'
                      : rep.export_format === 'pdf_print'
                      ? 'PDF'
                      : rep.export_format;

                  return (
                    <div
                      key={rep.id}
                      className="bg-surface-container border border-outline-variant/25 rounded-lg p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-secondary-fixed truncate">
                            {rep.report_code}
                          </div>
                          <div className="text-[11px] text-on-surface-variant truncate">
                            {rep.file_name || 'Saved report snapshot'}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant/30 text-[10px] uppercase shrink-0">
                          {formatBadge}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-on-surface-variant">
                        <span>{hasCloudFile ? formatReportFileSize(rep.file_size) : 'Snapshot'}</span>
                        <span>•</span>
                        <span>{rep.prepared_by || '-'}</span>
                        <span>•</span>
                        <span>{new Date(rep.created_at).toLocaleString()}</span>
                      </div>
                      {renderReportActions(rep, true)}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
