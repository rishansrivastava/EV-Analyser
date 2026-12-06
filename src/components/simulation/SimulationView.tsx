import React, { useState } from 'react';
import { ChassisParameters, ComponentLoad, CalculationResults, DynamicLoadState } from '../../types/chassis';
import type { SimulationResultRow } from '../../types/database';
import { ChassisCanvas3D, CameraPreset } from './ChassisCanvas3D';
import { SideTelemetryPanel } from './SideTelemetryPanel';
import { RotateCcw, Box, Layers, Eye, Camera, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';

interface SimulationViewProps {
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  onUpdateComponent: (id: string, updated: Partial<ComponentLoad>) => void;
  onResetProject?: () => void;
  simulationSnapshots?: SimulationResultRow[];
  onSaveSnapshot?: () => Promise<void>;
  onDeleteSnapshot?: (snapshotId: string) => Promise<void>;
}

export const SimulationView: React.FC<SimulationViewProps> = ({
  chassis,
  components,
  results,
  onUpdateComponent,
  simulationSnapshots = [],
  onSaveSnapshot,
  onDeleteSnapshot,
}) => {
  // Independent visual layer controls (all visualization layers enabled by default)
  const [showLoadArrows, setShowLoadArrows] = useState(true);
  const [showLoadLabels, setShowLoadLabels] = useState(true);
  const [showWheelArrows, setShowWheelArrows] = useState(true);
  const [showWheelLabels, setShowWheelLabels] = useState(true);
  const [showCG, setShowCG] = useState(true);
  const [showCGLabel, setShowCGLabel] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showValues, setShowValues] = useState(true);

  // Camera preset and reset trigger
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('isometric');
  const [resetKey, setResetKey] = useState(0);

  // Dynamic load state from 60FPS physics integration
  const [dynamicState, setDynamicState] = useState<DynamicLoadState | null>(null);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotFeedback, setSnapshotFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSaveSnapshot = async () => {
    if (!onSaveSnapshot) return;
    setSavingSnapshot(true);
    setSnapshotFeedback(null);
    try {
      await onSaveSnapshot();
      setSnapshotFeedback({ type: 'success', text: 'Static equilibrium snapshot saved to Supabase.' });
      setTimeout(() => setSnapshotFeedback(null), 4000);
    } catch (err) {
      setSnapshotFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save simulation snapshot.',
      });
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleUpdateMass = (id: string, mass: number) => {
    onUpdateComponent(id, { mass });
  };

  const handleResetCamera = () => {
    setCameraPreset('isometric');
    setResetKey((prev) => prev + 1);
    setDynamicState(null);
  };

  return (
    <div className="space-y-6 animate-fadeIn font-mono">
      {/* ======================================================== */}
      {/* TOP SIMULATION CONTROL & LAYER TOOLBAR                    */}
      {/* ======================================================== */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between bg-surface-container-low p-4 rounded-xl border border-outline-variant/30 shadow-lg gap-4 text-xs">
        {/* Left: View Presets & Camera Reset */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-surface-container p-1 rounded-lg border border-outline-variant/30">
            <button
              onClick={() => setCameraPreset('isometric')}
              title="Isometric 3D Camera Perspective"
              className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                cameraPreset === 'isometric'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Box className="w-3.5 h-3.5" /> 3D Isometric
            </button>
            <button
              onClick={() => setCameraPreset('top')}
              title="Top View (XY Ground Plane)"
              className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                cameraPreset === 'top'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Top (XY)
            </button>
            <button
              onClick={() => setCameraPreset('side')}
              title="Side Elevation (XZ Profile)"
              className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer ${
                cameraPreset === 'side'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Side (XZ)
            </button>
            <button
              onClick={() => setCameraPreset('front')}
              title="Front View (YZ Track Alignment)"
              className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer ${
                cameraPreset === 'front'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Front (YZ)
            </button>
          </div>

          <button
            onClick={handleResetCamera}
            title="Reset 3D camera pan, zoom, and orientation"
            className="flex items-center gap-1.5 bg-surface-container-highest text-on-surface px-3 py-2 rounded-lg font-semibold hover:bg-surface-bright transition-all border border-outline-variant/40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-secondary-fixed" /> RESET CAMERA
          </button>

          {onSaveSnapshot && (
            <button
              type="button"
              onClick={() => void handleSaveSnapshot()}
              disabled={savingSnapshot}
              title="Save current static equilibrium calculation snapshot to database"
              className="flex items-center gap-1.5 bg-secondary-container text-on-secondary-container px-3 py-2 rounded-lg font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{savingSnapshot ? 'SAVING...' : 'SAVE SNAPSHOT'}</span>
            </button>
          )}
        </div>

        {/* Right: Independent Visual Layer Toggles */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs select-none">
          <div className="flex items-center gap-1 text-[11px] text-on-surface-variant mr-1">
            <Eye className="w-3.5 h-3.5" /> Layers:
          </div>

          {/* Load Arrows */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showLoadArrows}
              onChange={(e) => setShowLoadArrows(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">Load Arrows</span>
          </label>

          {/* Load Cards */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showLoadLabels}
              onChange={(e) => setShowLoadLabels(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">Load Cards</span>
          </label>

          {/* Wheel Arrows */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showWheelArrows}
              onChange={(e) => setShowWheelArrows(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">Wheel Arrows</span>
          </label>

          {/* Wheel Cards */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showWheelLabels}
              onChange={(e) => setShowWheelLabels(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">Wheel Cards</span>
          </label>

          {/* CG Marker */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showCG}
              onChange={(e) => setShowCG(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">CG Marker</span>
          </label>

          {/* CG Label */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showCGLabel}
              onChange={(e) => setShowCGLabel(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">CG Label</span>
          </label>

          {/* Dimensions */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showDimensions}
              onChange={(e) => setShowDimensions(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">Dimensions</span>
          </label>

          {/* Force Values */}
          <label className="flex items-center gap-1.5 cursor-pointer text-on-surface bg-surface-container/60 hover:bg-surface-container px-2 py-1 rounded border border-outline-variant/20 transition-colors">
            <input
              type="checkbox"
              checked={showValues}
              onChange={(e) => setShowValues(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-surface-container-highest border-outline accent-secondary-fixed cursor-pointer"
            />
            <span className="text-on-surface-variant">Force Values</span>
          </label>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MAIN VIEWPORT & SIDE TELEMETRY PANEL GRID                */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 h-[480px] xl:h-[500px] 2xl:h-[580px] flex">
          <ChassisCanvas3D
            chassis={chassis}
            components={components}
            results={results}
            showLoadArrows={showLoadArrows}
            showLoadLabels={showLoadLabels}
            showWheelArrows={showWheelArrows}
            showWheelLabels={showWheelLabels}
            showCG={showCG}
            showCGLabel={showCGLabel}
            showDimensions={showDimensions}
            showValues={showValues}
            cameraPreset={cameraPreset}
            resetKey={resetKey}
            onDynamicUpdate={setDynamicState}
          />
        </div>

        <div className="h-[480px] xl:h-[500px] 2xl:h-[580px]">
          <SideTelemetryPanel
            results={results}
            dynamicState={dynamicState}
            components={components}
            onUpdateMass={handleUpdateMass}
          />
        </div>
      </div>

      {/* Explicit Snapshot Feedback */}
      {snapshotFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            snapshotFeedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-error-container/50 border-error/50 text-on-error-container'
          }`}
        >
          <div className="flex items-center gap-2">
            {snapshotFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{snapshotFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setSnapshotFeedback(null)}
            className="text-on-surface-variant hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Saved Static Simulation Snapshots History */}
      {onSaveSnapshot && (
        <div className="bg-surface-container-low p-5 rounded-xl border border-outline-variant/30 shadow-xl space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-2.5">
            <span className="font-bold text-on-surface">
              Saved Static Simulation Snapshots ({simulationSnapshots.length})
            </span>
            <span className="text-[11px] font-sans text-on-surface-variant">
              Persisted explicitly on request (2D static solver baseline, excluding 60 FPS driving frames)
            </span>
          </div>

          {simulationSnapshots.length === 0 ? (
            <div className="bg-surface-container p-4 rounded-lg border border-dashed border-outline-variant/40 text-center text-on-surface-variant font-sans">
              No saved simulation snapshots for this project yet. Click &ldquo;SAVE SNAPSHOT&rdquo; to record the current static equilibrium results.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {simulationSnapshots.slice(0, 6).map((snap) => (
                <div
                  key={snap.id}
                  className="bg-surface-container p-3 rounded-lg border border-outline-variant/30 flex items-start justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-bold text-secondary-fixed">
                      {snap.total_mass_kg.toFixed(1)} kg • {snap.front_pct.toFixed(1)}% F / {snap.rear_pct.toFixed(1)}% R
                    </div>
                    <div className="text-[11px] text-on-surface-variant">
                      CG: ({Math.round(snap.cg_x_mm)}, {Math.round(snap.cg_y_mm)}) mm
                    </div>
                    <div className="text-[10px] text-on-surface-variant/80">
                      {new Date(snap.created_at).toLocaleString()}
                    </div>
                  </div>
                  {onDeleteSnapshot && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSnapshot(snap.id)}
                      title="Delete snapshot"
                      className="p-1.5 text-error hover:bg-error-container/50 rounded cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
