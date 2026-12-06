import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { ChassisParameters, ComponentLoad } from './types/chassis';
import type { ProjectRow, ReportRow, SimulationResultRow } from './types/database';
import { solveChassisLoadDistribution } from './physics/calculator';
import { Sidebar, ViewTab, SaveStatus } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { ProjectInputsView } from './components/inputs/ProjectInputsView';
import { SimulationView } from './components/simulation/SimulationView';
import { AnalysisView } from './components/analysis/AnalysisView';
import { ReportsView } from './components/reports/ReportsView';
import { DashboardView } from './components/dashboard/DashboardView';
import { ResetModal } from './components/common/ResetModal';
import { ProjectManagerModal } from './components/projects/ProjectManagerModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { NotificationProvider, useNotifications } from './contexts/NotificationContext';
import { AuthScreen } from './components/auth/AuthScreen';
import {
  createProjectWithData,
  deleteProjectById,
  deleteReportRecord,
  deleteSimulationSnapshot,
  generateUuid,
  listUserProjects,
  loadProjectBundle,
  saveProjectInputs,
  saveReportRecord,
  saveSimulationSnapshot,
  updateProjectMetadata,
  validateProjectInputsForDatabase,
} from './services/projectService';
import {
  DuplicateUploadError,
  deleteStoredReportAndRecord,
  uploadAndSaveReportFile,
} from './services/reportStorageService';
import { FolderPlus, AlertTriangle } from 'lucide-react';

export const DEFAULT_DEMO_CHASSIS: ChassisParameters = {
  length: 4200,
  width: 1900,
  wheelbase: 2650,
  trackF: 1580,
  trackR: 1580,
  ohF: 850,
  ohR: 700,
};

export const DEFAULT_DEMO_COMPONENTS: ComponentLoad[] = [
  { id: 'driver', name: 'Driver', mass: 70, x: 850, y: 350, color: '#ff7849' },
  { id: 'motor', name: 'Motor', mass: 45, x: 1550, y: -200, color: '#ff7849' },
  { id: 'seat', name: 'Driver Seat', mass: 15, x: 900, y: 200, color: '#ff7849' },
  { id: 'suspension', name: 'Suspension Assembly', mass: 30, x: 1100, y: 0, color: '#ff7849' },
  { id: 'other', name: 'Other Load', mass: 50, x: 1200, y: 0, color: '#ff7849' },
];

function createDemoComponentsWithUuids(): ComponentLoad[] {
  return DEFAULT_DEMO_COMPONENTS.map((comp) => ({
    ...comp,
    id: generateUuid(),
  }));
}

const VALID_VIEWS: ViewTab[] = ['inputs', 'simulation', 'dashboard', 'analysis', 'reports'];
const activeBootstrapPromises = new Map<string, Promise<ProjectRow[]>>();

function getLastProjectStorageKey(userId: string): string {
  return `emotion_active_project_${userId}`;
}

function serializeInputs(chassis: ChassisParameters, components: ComponentLoad[]): string {
  return JSON.stringify({ chassis, components });
}

function AuthenticatedWorkspace() {
  const { user, profile } = useAuth();
  const { notify } = useNotifications();
  const userId = user!.id;

  const getInitialTab = (): ViewTab => {
    const hash = window.location.hash.replace(/^#\/?/, '') as ViewTab;
    if (VALID_VIEWS.includes(hash)) {
      return hash;
    }
    return 'simulation'; // Open directly on 3D Simulation
  };

  const [activeView, setActiveView] = useState<ViewTab>(getInitialTab);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectLoading, setProjectLoading] = useState<boolean>(true);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);

  const [chassis, setChassis] = useState<ChassisParameters>(DEFAULT_DEMO_CHASSIS);
  const [components, setComponents] = useState<ComponentLoad[]>(() =>
    createDemoComponentsWithUuids()
  );
  const [simulationSnapshots, setSimulationSnapshots] = useState<SimulationResultRow[]>([]);
  const [savedReports, setSavedReports] = useState<ReportRow[]>([]);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);

  const activeProjectIdRef = useRef<string | null>(null);
  const inputsRevisionRef = useRef<number>(0);
  const lastSavedSignatureRef = useRef<string>('');
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevEquilibriumValidRef = useRef<boolean | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  useEffect(() => {
    activeProjectIdRef.current = activeProjectId;
  }, [activeProjectId]);

  useEffect(() => {
    if (window.location.hash !== `#${activeView}`) {
      window.location.hash = activeView;
    }
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '') as ViewTab;
      if (VALID_VIEWS.includes(hash)) {
        setActiveView(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [activeView]);

  const applyLoadedBundle = useCallback(
    (bundle: {
      project: ProjectRow;
      chassis: ChassisParameters;
      components: ComponentLoad[];
      simulationResults: SimulationResultRow[];
      reports: ReportRow[];
    }) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      inputsRevisionRef.current += 1;
      prevEquilibriumValidRef.current = null;
      lastSavedSignatureRef.current = serializeInputs(bundle.chassis, bundle.components);
      setActiveProjectId(bundle.project.id);
      activeProjectIdRef.current = bundle.project.id;
      setChassis(bundle.chassis);
      setComponents(bundle.components);
      setSimulationSnapshots(bundle.simulationResults);
      setSavedReports(bundle.reports);
      setSaveStatus('saved');
      setSaveError(null);
      try {
        localStorage.setItem(getLastProjectStorageKey(userId), bundle.project.id);
      } catch {
        // Ignore storage restrictions
      }
    },
    [userId]
  );

  // Initial load of user's projects on authenticated mount (StrictMode-safe deduplication)
  useEffect(() => {
    let cancelled = false;

    const initializeProjects = async () => {
      setProjectLoading(true);
      setProjectLoadError(null);
      try {
        let fetchPromise = activeBootstrapPromises.get(userId);
        if (!fetchPromise) {
          fetchPromise = (async () => {
            const existing = await listUserProjects(userId, true);
            if (existing.length > 0) {
              return existing;
            }
            // Bootstrap a default starter project for first-time users
            const starter = await createProjectWithData({
              userId,
              name: 'EV Chassis Baseline',
              description: 'Default 4-wheel EV skateboard chassis configuration',
              chassis: DEFAULT_DEMO_CHASSIS,
              components: createDemoComponentsWithUuids(),
            });
            return [starter.project];
          })().finally(() => {
            activeBootstrapPromises.delete(userId);
          });
          activeBootstrapPromises.set(userId, fetchPromise);
        }

        const userProjects = await fetchPromise;
        if (cancelled) return;

        setProjects(userProjects);
        if (userProjects.length === 0) {
          setActiveProjectId(null);
          return;
        }

        let preferredId: string | null = null;
        try {
          preferredId = localStorage.getItem(getLastProjectStorageKey(userId));
        } catch {
          preferredId = null;
        }

        const chosen =
          userProjects.find((p) => p.id === preferredId && !p.is_archived) ||
          userProjects.find((p) => !p.is_archived) ||
          userProjects[0];

        const bundle = await loadProjectBundle(chosen.id, DEFAULT_DEMO_CHASSIS);
        if (cancelled) return;
        applyLoadedBundle(bundle);
      } catch (err) {
        if (!cancelled) {
          setProjectLoadError(
            err instanceof Error ? err.message : 'Failed to load user projects from Supabase.'
          );
        }
      } finally {
        if (!cancelled) {
          setProjectLoading(false);
        }
      }
    };

    void initializeProjects();

    return () => {
      cancelled = true;
    };
  }, [userId, applyLoadedBundle]);

  const performSave = useCallback(
    async (
      targetProjectId: string,
      targetChassis: ChassisParameters,
      targetComponents: ComponentLoad[],
      revisionAtStart: number,
      source: 'autosave' | 'manual' = 'autosave'
    ): Promise<boolean> => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const result = await saveProjectInputs(targetProjectId, targetChassis, targetComponents);

        // Ignore stale completion if user switched away from this project
        if (activeProjectIdRef.current !== targetProjectId) {
          return false;
        }

        setProjects((prev) =>
          prev.map((p) =>
            p.id === targetProjectId
              ? { ...p, updated_at: result.projectUpdatedAt, last_opened_at: result.projectUpdatedAt }
              : p
          )
        );

        if (inputsRevisionRef.current === revisionAtStart) {
          lastSavedSignatureRef.current = serializeInputs(result.chassis, result.components);
          if (Object.keys(result.idRemap).length > 0) {
            setComponents(result.components);
          }
          setSaveStatus('saved');
        } else {
          // User edited further while save was in flight: remap IDs safely and keep dirty
          if (Object.keys(result.idRemap).length > 0) {
            setComponents((prev) =>
              prev.map((c) => (result.idRemap[c.id] ? { ...c, id: result.idRemap[c.id] } : c))
            );
          }
          setSaveStatus('unsaved');
        }
        return true;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to save changes.';
        if (activeProjectIdRef.current === targetProjectId) {
          setSaveStatus('error');
          setSaveError(errorMessage);
        }
        void notify({
          title: source === 'autosave' ? 'Autosave Failed' : 'Database Save Failed',
          message: errorMessage,
          type: 'error',
          category: 'system',
          link: 'inputs',
          dedupeKey: `save-error:${targetProjectId}:${source}:${errorMessage}`,
          cooldownMs: 15000,
        });
        return false;
      }
    },
    [notify]
  );

  // Debounced auto-save for chassis_parameters and components (valid inputs only)
  useEffect(() => {
    if (!activeProjectId || projectLoading) return;

    const currentSignature = serializeInputs(chassis, components);
    if (currentSignature === lastSavedSignatureRef.current) {
      return;
    }

    setSaveStatus('unsaved');

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const validationErr = validateProjectInputsForDatabase(chassis, components);
    if (validationErr) {
      // Wait for user to finish typing valid geometry/names before writing to DB
      return;
    }

    const revisionSnapshot = inputsRevisionRef.current;
    const projectSnapshot = activeProjectId;

    debounceTimerRef.current = setTimeout(() => {
      void performSave(projectSnapshot, chassis, components, revisionSnapshot, 'autosave');
    }, 1000);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [activeProjectId, projectLoading, chassis, components, performSave]);

  const handleManualSave = useCallback(async () => {
    if (!activeProjectId) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const validationErr = validateProjectInputsForDatabase(chassis, components);
    if (validationErr) {
      setSaveStatus('error');
      setSaveError(validationErr);
      void notify({
        title: 'Validation Error',
        message: validationErr,
        type: 'error',
        category: 'system',
        link: 'inputs',
        dedupeKey: `validation-error:${activeProjectId}:${validationErr}`,
        cooldownMs: 8000,
      });
      return;
    }

    const saved = await performSave(
      activeProjectId,
      chassis,
      components,
      inputsRevisionRef.current,
      'manual'
    );
    if (saved) {
      void notify({
        title: 'Project Saved',
        message: `Saved chassis parameters and ${components.length} components for "${activeProject?.name || 'EV Chassis'}".`,
        type: 'success',
        category: 'project',
        link: 'inputs',
        dedupeKey: `manual-save:${activeProjectId}`,
        cooldownMs: 3000,
      });
    }
  }, [activeProject, activeProjectId, chassis, components, notify, performSave]);

  const flushPendingSaveBeforeSwitch = useCallback(async () => {
    if (!activeProjectId) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const currentSig = serializeInputs(chassis, components);
    if (currentSig !== lastSavedSignatureRef.current) {
      const validationErr = validateProjectInputsForDatabase(chassis, components);
      if (!validationErr) {
        await performSave(activeProjectId, chassis, components, inputsRevisionRef.current);
      }
    }
  }, [activeProjectId, chassis, components, performSave]);

  const handleSelectProject = useCallback(
    async (projectId: string) => {
      if (projectId === activeProjectId) return;
      setProjectLoading(true);
      setProjectLoadError(null);
      try {
        await flushPendingSaveBeforeSwitch();
        const bundle = await loadProjectBundle(projectId, DEFAULT_DEMO_CHASSIS);
        applyLoadedBundle(bundle);
      } catch (err) {
        setProjectLoadError(err instanceof Error ? err.message : 'Failed to open selected project.');
      } finally {
        setProjectLoading(false);
      }
    },
    [activeProjectId, flushPendingSaveBeforeSwitch, applyLoadedBundle]
  );

  const handleCreateProject = useCallback(
    async (name: string, description: string, template: 'demo' | 'blank') => {
      await flushPendingSaveBeforeSwitch();
      const bundle = await createProjectWithData({
        userId,
        name,
        description,
        chassis: DEFAULT_DEMO_CHASSIS,
        components: template === 'demo' ? createDemoComponentsWithUuids() : [],
      });
      setProjects((prev) => [bundle.project, ...prev]);
      applyLoadedBundle(bundle);
      void notify({
        title: 'Project Created',
        message: `Created "${bundle.project.name}" (${template === 'demo' ? 'Starter Baseline' : 'Blank Chassis'}).`,
        type: 'success',
        category: 'project',
        link: 'inputs',
        dedupeKey: `project-create:${bundle.project.id}`,
      });
    },
    [userId, flushPendingSaveBeforeSwitch, applyLoadedBundle, notify]
  );

  const handleUpdateProjectMeta = useCallback(
    async (
      projectId: string,
      updates: { name?: string; description?: string | null; is_archived?: boolean }
    ) => {
      const updated = await updateProjectMetadata(projectId, updates);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
      const actionLabel =
        updates.is_archived === true
          ? 'archived'
          : updates.is_archived === false
          ? 'restored'
          : 'updated';
      void notify({
        title: 'Project Updated',
        message: `Project "${updated.name}" was ${actionLabel}.`,
        type: 'info',
        category: 'project',
        link: 'dashboard',
        dedupeKey: `project-update:${projectId}:${actionLabel}:${updated.name}`,
      });
    },
    [notify]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      const targetName = projects.find((p) => p.id === projectId)?.name || 'Project';
      await deleteProjectById(projectId);
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      void notify({
        title: 'Project Deleted',
        message: `Deleted project "${targetName}" and its associated chassis data.`,
        type: 'warning',
        category: 'project',
        link: 'dashboard',
        dedupeKey: `project-delete:${projectId}`,
      });

      if (activeProjectId === projectId) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        const nextProject = remaining.find((p) => !p.is_archived) || remaining[0];
        if (nextProject) {
          const bundle = await loadProjectBundle(nextProject.id, DEFAULT_DEMO_CHASSIS);
          applyLoadedBundle(bundle);
        } else {
          setActiveProjectId(null);
          activeProjectIdRef.current = null;
          setChassis(DEFAULT_DEMO_CHASSIS);
          setComponents([]);
          setSimulationSnapshots([]);
          setSavedReports([]);
          setSaveStatus('saved');
          lastSavedSignatureRef.current = serializeInputs(DEFAULT_DEMO_CHASSIS, []);
          try {
            localStorage.removeItem(getLastProjectStorageKey(userId));
          } catch {
            // Ignore storage restrictions
          }
        }
      }
    },
    [projects, activeProjectId, applyLoadedBundle, userId, notify]
  );

  // Single source of truth calculation results (Physics Engine untouched)
  const results = useMemo(() => {
    return solveChassisLoadDistribution(chassis, components);
  }, [chassis, components]);

  // Alert only on live equilibrium validity degradation (valid -> invalid), never per frame
  useEffect(() => {
    if (!activeProjectId || projectLoading) {
      prevEquilibriumValidRef.current = null;
      return;
    }
    const isValid = results.equilibrium.isValid;
    const wasValid = prevEquilibriumValidRef.current;
    prevEquilibriumValidRef.current = isValid;

    if (wasValid === true && !isValid) {
        void notify({
          title: 'Equilibrium Warning',
          message:
            results.equilibrium.warningMessage ||
            'Static load equilibrium or CG placement moved outside valid limits.',
          type: 'warning',
          category: 'simulation',
          link: 'analysis',
          dedupeKey: `eq-warn:${activeProjectId}:${results.equilibrium.warningMessage || 'invalid'}`,
          cooldownMs: 10000,
        });
      }
    },
    [
      activeProjectId,
      notify,
      projectLoading,
      results.equilibrium.isValid,
      results.equilibrium.warningMessage,
    ],
  );

  const handleUpdateChassis = (updated: ChassisParameters) => {
    inputsRevisionRef.current += 1;
    setSaveError(null);
    setChassis(updated);
  };

  const handleUpdateComponent = (id: string, updated: Partial<ComponentLoad>) => {
    inputsRevisionRef.current += 1;
    setSaveError(null);
    setComponents((prev) => prev.map((c) => (c.id === id ? { ...c, ...updated } : c)));
  };

  const handleAddComponent = () => {
    inputsRevisionRef.current += 1;
    setSaveError(null);
    setComponents((prev) => [
      ...prev,
      {
        id: generateUuid(),
        name: 'New Component',
        mass: 20,
        x: 1000,
        y: 0,
        color: '#ff7849',
      },
    ]);
  };

  const handleRemoveComponent = (id: string) => {
    inputsRevisionRef.current += 1;
    setSaveError(null);
    setComponents((prev) => prev.filter((c) => c.id !== id));
  };

  const handleResetProject = () => {
    inputsRevisionRef.current += 1;
    setSaveError(null);
    setChassis(DEFAULT_DEMO_CHASSIS);
    setComponents(createDemoComponentsWithUuids());
  };

  const handleSaveSimulationSnapshot = useCallback(async () => {
    if (!activeProjectId) {
      throw new Error('Create or select a project before saving simulation snapshots.');
    }
    try {
      const saved = await saveSimulationSnapshot(activeProjectId, chassis, components, results);
      setSimulationSnapshots((prev) => [saved, ...prev]);
      void notify({
        title: 'Simulation Snapshot Saved',
        message: `Recorded static load distribution (${results.totalMassKg.toFixed(1)} kg total, ${results.axleReactions.frontPct.toFixed(1)}% front) for "${activeProject?.name || 'EV Chassis'}".`,
        type: 'success',
        category: 'simulation',
        link: 'simulation',
        dedupeKey: `sim-snapshot:${saved.id}`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save simulation snapshot.';
      void notify({
        title: 'Simulation Save Failed',
        message,
        type: 'error',
        category: 'simulation',
        link: 'simulation',
        dedupeKey: `sim-snapshot-err:${activeProjectId}:${message}`,
        cooldownMs: 8000,
      });
      throw err;
    }
  }, [activeProject, activeProjectId, chassis, components, notify, results]);

  const handleDeleteSimulationSnapshot = useCallback(async (snapshotId: string) => {
    await deleteSimulationSnapshot(snapshotId);
    setSimulationSnapshots((prev) => prev.filter((s) => s.id !== snapshotId));
  }, []);

  const handleSaveReport = useCallback(
    async (
      format: 'csv' | 'pdf_print' | 'snapshot',
      reportCode: string,
      title: string,
      preparedBy: string,
      fileOptions?: {
        fileBlob: Blob;
        fileName: string;
        mimeType?: 'application/pdf' | 'text/csv';
      }
    ) => {
      if (!activeProjectId) {
        throw new Error('Create or select a project before saving report records.');
      }
      try {
        const latestSimId = simulationSnapshots[0]?.id || null;
        const { report, createdSimulationResult } =
          fileOptions && (format === 'csv' || format === 'pdf_print')
            ? await uploadAndSaveReportFile({
                projectId: activeProjectId,
                simulationResultId: latestSimId,
                reportCode,
                title,
                exportFormat: format,
                preparedBy,
                chassis,
                components,
                results,
                fileBlob: fileOptions.fileBlob,
                fileName: fileOptions.fileName,
                mimeType: fileOptions.mimeType,
              })
            : await saveReportRecord({
                projectId: activeProjectId,
                simulationResultId: latestSimId,
                reportCode,
                title,
                exportFormat: format,
                preparedBy,
                chassis,
                components,
                results,
              });
        if (createdSimulationResult) {
          setSimulationSnapshots((prev) => [createdSimulationResult, ...prev]);
        }
        setSavedReports((prev) => [report, ...prev]);

        const isSnapshotReport = format === 'snapshot';
        const formatLabel =
          format === 'csv'
            ? 'CSV cloud report'
            : format === 'pdf_print'
            ? 'PDF cloud report'
            : 'CAE snapshot report';
        void notify({
          title: isSnapshotReport ? 'Report Generated' : 'Report Exported',
          message: `Saved ${formatLabel} (${reportCode}) for "${activeProject?.name || 'EV Chassis'}".`,
          type: 'success',
          category: 'report',
          link: 'reports',
          dedupeKey: `report-save:${report.id}`,
        });
      } catch (err) {
        if (!(err instanceof DuplicateUploadError)) {
          const message =
            err instanceof Error ? err.message : 'Failed to save report metadata.';
          void notify({
            title: 'Report Save Failed',
            message,
            type: 'error',
            category: 'report',
            link: 'reports',
            dedupeKey: `report-save-err:${activeProjectId}:${format}:${message}`,
            cooldownMs: 8000,
          });
        }
        throw err;
      }
    },
    [activeProject, activeProjectId, simulationSnapshots, chassis, components, results, notify]
  );

  const handleDeleteReport = useCallback(
    async (reportId: string) => {
      const target = savedReports.find((r) => r.id === reportId);
      if (target) {
        await deleteStoredReportAndRecord(target);
      } else {
        await deleteReportRecord(reportId);
      }
      setSavedReports((prev) => prev.filter((r) => r.id !== reportId));
    },
    [savedReports]
  );

  const preparedByDefault = profile?.full_name || user?.email || null;

  return (
    <div className="min-h-screen bg-surface text-on-surface font-sans">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenResetModal={() => setIsResetModalOpen(true)}
        projects={projects}
        activeProject={activeProject}
        saveStatus={saveStatus}
        onSelectProject={(id) => void handleSelectProject(id)}
        onOpenProjectManager={() => setIsProjectModalOpen(true)}
        onSaveProject={() => void handleManualSave()}
      />

      <Header
        activeView={activeView}
        projectName={activeProject?.name || null}
        saveStatus={saveStatus}
        onSaveProject={() => void handleManualSave()}
        onNavigate={setActiveView}
      />

      <main className="pl-72 pt-24 pb-12 px-8 min-h-screen bg-surface">
        {projectLoadError && (
          <div className="mb-6 bg-error-container/50 border border-error/50 p-4 rounded-xl flex items-center justify-between gap-3 text-xs font-mono text-on-error-container">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-error shrink-0" />
              <span>{projectLoadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setProjectLoadError(null)}
              className="cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {projectLoading ? (
          <div className="bg-surface-container-low border border-outline-variant/30 rounded-xl p-10 flex items-center justify-center gap-3 font-mono text-xs shadow-xl">
            <span className="w-4 h-4 border-2 border-secondary-fixed border-t-transparent rounded-full animate-spin" />
            <span className="text-secondary-fixed font-semibold">
              Loading EV chassis workspace from Supabase...
            </span>
          </div>
        ) : !activeProject ? (
          <div className="bg-surface-container-low border border-outline-variant/30 rounded-xl p-10 text-center space-y-4 font-mono shadow-xl max-w-xl mx-auto mt-8">
            <FolderPlus className="w-10 h-10 text-secondary-fixed mx-auto" />
            <h2 className="text-lg font-bold text-on-surface">No Active EV Chassis Project</h2>
            <p className="text-xs font-sans text-on-surface-variant">
              Create a new project or restore an archived project to configure chassis dimensions, run 3D simulations, and save engineering reports.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsProjectModalOpen(true)}
                className="px-4 py-2.5 bg-secondary-container text-on-secondary-container font-bold rounded-lg text-xs hover:brightness-110 transition-all cursor-pointer"
              >
                Open Project Manager
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCreateProject(
                    'EV Chassis Baseline',
                    'Default 4-wheel EV skateboard chassis configuration',
                    'demo'
                  )
                }
                className="px-4 py-2.5 bg-surface-container-high text-secondary-fixed border border-outline-variant/40 rounded-lg text-xs hover:bg-surface-bright transition-colors cursor-pointer"
              >
                Create Starter Baseline
              </button>
            </div>
          </div>
        ) : (
          <>
            {activeView === 'inputs' && (
              <ProjectInputsView
                chassis={chassis}
                components={components}
                results={results}
                onUpdateChassis={handleUpdateChassis}
                onUpdateComponent={handleUpdateComponent}
                onAddComponent={handleAddComponent}
                onRemoveComponent={handleRemoveComponent}
                onNavigateToSimulation={() => setActiveView('simulation')}
                saveStatus={saveStatus}
                saveError={saveError}
                onSaveInputs={() => void handleManualSave()}
              />
            )}

            {activeView === 'dashboard' && (
              <DashboardView
                project={activeProject}
                chassis={chassis}
                components={components}
                results={results}
                simulationSnapshotCount={simulationSnapshots.length}
                savedReportCount={savedReports.length}
                onNavigate={setActiveView}
                onRestoreDemo={handleResetProject}
                onManageProjects={() => setIsProjectModalOpen(true)}
              />
            )}

            {activeView === 'simulation' && (
              <SimulationView
                chassis={chassis}
                components={components}
                results={results}
                onUpdateComponent={handleUpdateComponent}
                onResetProject={handleResetProject}
                simulationSnapshots={simulationSnapshots}
                onSaveSnapshot={handleSaveSimulationSnapshot}
                onDeleteSnapshot={handleDeleteSimulationSnapshot}
              />
            )}

            {activeView === 'analysis' && (
              <AnalysisView
                chassis={chassis}
                components={components}
                results={results}
                onNavigateToSimulation={() => setActiveView('simulation')}
                onNavigateToReports={() => setActiveView('reports')}
                onNavigateToInputs={() => setActiveView('inputs')}
                onSaveSnapshot={handleSaveSimulationSnapshot}
              />
            )}

            {activeView === 'reports' && (
              <ReportsView
                projectName={activeProject.name}
                preparedByDefault={preparedByDefault}
                chassis={chassis}
                components={components}
                results={results}
                onNavigateToInputs={() => setActiveView('inputs')}
                onNavigateToSimulation={() => setActiveView('simulation')}
                onNavigateToAnalysis={() => setActiveView('analysis')}
                savedReports={savedReports}
                reportsLoading={projectLoading}
                onSaveReport={handleSaveReport}
                onDeleteReport={handleDeleteReport}
              />
            )}
          </>
        )}
      </main>

      <ResetModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirm={handleResetProject}
      />

      <ProjectManagerModal
        isOpen={isProjectModalOpen}
        onClose={() => setIsProjectModalOpen(false)}
        projects={projects}
        activeProjectId={activeProjectId}
        busy={projectLoading}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onUpdateProject={handleUpdateProjectMeta}
        onDeleteProject={handleDeleteProject}
      />
    </div>
  );
}

function AuthGate() {
  const { user, session, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center font-mono p-6">
        <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl px-6 py-5 flex items-center gap-3 shadow-xl text-xs">
          <span className="w-4 h-4 border-2 border-secondary-fixed border-t-transparent rounded-full animate-spin" />
          <span className="text-secondary-fixed font-semibold">
            Verifying authentication session...
          </span>
        </div>
      </div>
    );
  }

  if (!user || !session) {
    return <AuthScreen />;
  }

  return (
    <NotificationProvider>
      <AuthenticatedWorkspace />
    </NotificationProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}
