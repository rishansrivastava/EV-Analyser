import React, { useMemo } from 'react';
import { ChassisParameters, ComponentLoad, CalculationResults } from '../../types/chassis';
import type { ProjectRow } from '../../types/database';
import { ViewTab } from '../layout/Sidebar';
import { ChassisPreview } from '../inputs/ChassisPreview';
import { validateChassisParameters, validateComponentMatrix } from '../../physics/validator';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  Scale,
  Package,
  Ruler,
  Compass,
  Layers,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sliders,
  Play,
  LineChart,
  FileText,
  ArrowRight,
  FolderKanban,
  Activity,
  RotateCcw,
} from 'lucide-react';

interface DashboardViewProps {
  project?: ProjectRow | null;
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  simulationSnapshotCount?: number;
  savedReportCount?: number;
  onNavigate: (view: ViewTab) => void;
  onRestoreDemo?: () => void;
  onManageProjects?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  chassis,
  components,
  results,
  simulationSnapshotCount = 0,
  savedReportCount = 0,
  onNavigate,
  onRestoreDemo,
  onManageProjects,
}) => {
  const { totalMassKg, totalWeightN, cg, axleReactions, wheelLoads, equilibrium } = results;

  // Validate current chassis geometry and applied loads matrix using existing physics validators
  const chassisValidation = useMemo(() => validateChassisParameters(chassis), [chassis]);
  const componentValidation = useMemo(() => validateComponentMatrix(components), [components]);

  const hasValidCalculation =
    chassisValidation.isValid && componentValidation.isValid && totalMassKg > 0 && chassis.wheelbase > 0;

  const activeMassCount = useMemo(
    () => components.filter((c) => c.mass > 0).length,
    [components]
  );

  // Derived physical forces in kN
  const totalWeightKn = totalWeightN / 1000;
  const frontForceKn = axleReactions.frontForce / 1000;
  const rearForceKn = axleReactions.rearForce / 1000;

  const flKn = wheelLoads.fl / 1000;
  const frKn = wheelLoads.fr / 1000;
  const rlKn = wheelLoads.rl / 1000;
  const rrKn = wheelLoads.rr / 1000;

  // Left / Right lateral distribution supported by existing solver wheelLoads
  const leftSideN = wheelLoads.fl + wheelLoads.rl;
  const rightSideN = wheelLoads.fr + wheelLoads.rr;
  const leftSideKn = leftSideN / 1000;
  const rightSideKn = rightSideN / 1000;
  const leftPct = totalWeightN > 0 ? (leftSideN / totalWeightN) * 100 : 0;
  const rightPct = totalWeightN > 0 ? (rightSideN / totalWeightN) * 100 : 0;

  // CG bias & wheelbase ratio
  const wheelbasePct = chassis.wheelbase > 0 ? (cg.x / chassis.wheelbase) * 100 : 0;
  const cgBiasLabel = cg.y > 0.5 ? 'Left bias' : cg.y < -0.5 ? 'Right bias' : 'Centered';

  // Chart data derived directly from solver output
  const wheelDistributionChart = useMemo(
    () => [
      { name: 'FL', label: 'Front-Left', forceKn: Number(flKn.toFixed(2)), pct: Number(wheelLoads.flPct.toFixed(1)), fill: '#00e3fd' },
      { name: 'FR', label: 'Front-Right', forceKn: Number(frKn.toFixed(2)), pct: Number(wheelLoads.frPct.toFixed(1)), fill: '#38bdf8' },
      { name: 'RL', label: 'Rear-Left', forceKn: Number(rlKn.toFixed(2)), pct: Number(wheelLoads.rlPct.toFixed(1)), fill: '#818cf8' },
      { name: 'RR', label: 'Rear-Right', forceKn: Number(rrKn.toFixed(2)), pct: Number(wheelLoads.rrPct.toFixed(1)), fill: '#a78bfa' },
    ],
    [flKn, frKn, rlKn, rrKn, wheelLoads]
  );

  const sortedComponents = useMemo(
    () => [...components].sort((a, b) => b.mass - a.mass),
    [components]
  );

  // Determine overall chassis config & solver status labels
  const chassisStatus = !chassisValidation.isValid
    ? { label: 'Geometry Invalid', tone: 'error' as const }
    : chassisValidation.warnings.length > 0
    ? { label: 'Geometry Warning', tone: 'warning' as const }
    : { label: 'Geometry Valid', tone: 'success' as const };

  const solverStatus = !hasValidCalculation
    ? { label: 'Awaiting Valid Inputs', tone: 'warning' as const }
    : !equilibrium.isValid
    ? { label: 'Equilibrium Warning', tone: 'error' as const }
    : { label: 'Static Solver Converged', tone: 'success' as const };

  const quickActions: {
    view: ViewTab;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    primary?: boolean;
  }[] = [
    {
      view: 'inputs',
      title: 'Configure Chassis',
      subtitle: 'Edit geometry parameters & component load matrix',
      icon: <Sliders className="w-4 h-4" />,
    },
    {
      view: 'simulation',
      title: 'Open 3D Simulation',
      subtitle: 'Inspect 3D chassis, force vectors & dynamic steering',
      icon: <Play className="w-4 h-4" />,
      primary: true,
    },
    {
      view: 'analysis',
      title: 'View Analysis',
      subtitle: 'Review moment equations, charts & engineering insights',
      icon: <LineChart className="w-4 h-4" />,
    },
    {
      view: 'reports',
      title: 'Generate / View Reports',
      subtitle: 'Export CSV dataset or print formal CAE PDF report',
      icon: <FileText className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-6 animate-fadeIn font-mono">
      {/* ======================================================== */}
      {/* 1. PROJECT OVERVIEW & QUICK ACCESS HEADER                */}
      {/* ======================================================== */}
      <div className="bg-surface-container-low p-5 sm:p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-secondary-fixed" />
                <h1 className="text-lg sm:text-xl font-bold text-on-surface">
                  Project: {project?.name || 'EV Chassis'}
                </h1>
              </div>
              <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-secondary-container/20 text-secondary-fixed border border-secondary-container/40">
                STATIC LOAD OVERVIEW
              </span>
              {project?.is_archived && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950/60 text-amber-300 border border-amber-500/40">
                  ARCHIVED
                </span>
              )}
              {onManageProjects && (
                <button
                  type="button"
                  onClick={onManageProjects}
                  className="text-[11px] text-secondary-fixed hover:underline cursor-pointer"
                >
                  Switch / Manage
                </button>
              )}
            </div>

            <p className="text-xs text-on-surface-variant font-sans">
              {project?.description
                ? project.description
                : 'E-MOTION EV Chassis Load Distribution Analyzer — static 2D rigid-body equilibrium summary and workspace navigation.'}
            </p>

            {/* Status Indicators Row */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px]">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold ${
                  chassisStatus.tone === 'success'
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                    : chassisStatus.tone === 'warning'
                    ? 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                    : 'bg-error-container/50 border-error/50 text-error'
                }`}
              >
                {chassisStatus.tone === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : chassisStatus.tone === 'warning' ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                Chassis: {chassisStatus.label}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold ${
                  solverStatus.tone === 'success'
                    ? 'bg-cyan-950/60 border-cyan-500/40 text-secondary-fixed'
                    : solverStatus.tone === 'warning'
                    ? 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                    : 'bg-error-container/50 border-error/50 text-error'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                Solver: {solverStatus.label}
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-outline-variant/40 bg-surface-container text-on-surface-variant">
                Loads: {components.length} {components.length === 1 ? 'component' : 'components'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-outline-variant/40 bg-surface-container text-on-surface-variant">
                Saved: {simulationSnapshotCount} snapshots • {savedReportCount} reports
              </span>
            </div>
          </div>

          {/* Quick Access Strip */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <button
              onClick={() => onNavigate('inputs')}
              className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/40 transition-colors cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-secondary-fixed" /> Inputs
            </button>
            <button
              onClick={() => onNavigate('simulation')}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-secondary-container text-on-secondary-container hover:brightness-110 font-bold rounded-lg shadow-md transition-all cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> 3D Simulation
            </button>
            <button
              onClick={() => onNavigate('analysis')}
              className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/40 transition-colors cursor-pointer"
            >
              <LineChart className="w-3.5 h-3.5 text-secondary-fixed" /> Analysis
            </button>
            <button
              onClick={() => onNavigate('reports')}
              className="flex items-center gap-1.5 px-3 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/40 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-secondary-fixed" /> Reports
            </button>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* EMPTY / INCOMPLETE OR WARNING STATE BANNER               */}
      {/* ======================================================== */}
      {!hasValidCalculation && (
        <div className="bg-amber-950/30 border border-amber-500/50 p-5 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <div className="font-bold text-sm text-amber-300">
                No Active Load Calculation Available
              </div>
              <p className="font-sans text-on-surface-variant leading-relaxed">
                {!chassisValidation.isValid
                  ? `Chassis geometry error: ${Object.values(chassisValidation.errors)[0]}`
                  : componentValidation.error ||
                    'Add at least one component with mass greater than 0 kg to compute Center of Gravity and axle/wheel load reactions.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs shrink-0">
            <button
              onClick={() => onNavigate('inputs')}
              className="px-4 py-2 bg-secondary-container text-on-secondary-container font-bold rounded-lg hover:brightness-110 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" /> Configure Inputs
            </button>
            {onRestoreDemo && (
              <button
                onClick={onRestoreDemo}
                className="px-3.5 py-2 bg-surface-container-high text-on-surface hover:bg-surface-bright rounded-lg border border-outline-variant/40 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-secondary-fixed" /> Load Demo Defaults
              </button>
            )}
          </div>
        </div>
      )}

      {hasValidCalculation && (chassisValidation.warnings.length > 0 || !equilibrium.isValid) && (
        <div className="bg-error-container/30 border border-error/50 p-4 rounded-xl flex items-start gap-3 text-error text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-sm">Configuration &amp; Equilibrium Advisory</div>
            {chassisValidation.warnings.map((w, idx) => (
              <p key={idx} className="font-sans text-on-error-container">
                • {w}
              </p>
            ))}
            {!equilibrium.isValid && equilibrium.warningMessage && (
              <p className="font-sans text-on-error-container">• {equilibrium.warningMessage}</p>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. OVERVIEW KPI CARDS (5 REQUIRED METRICS)               */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
        {/* Card 1: Total Mass */}
        <div className="bg-surface-container-low p-5 rounded-xl border border-outline-variant/30 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant text-[11px]">
            <span>TOTAL VEHICLE MASS</span>
            <Scale className="w-4 h-4 text-secondary-fixed" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-on-surface">
              {totalMassKg.toFixed(1)}{' '}
              <span className="text-sm font-normal text-on-surface-variant">kg</span>
            </div>
            <div className="text-xs text-secondary-fixed mt-1">
              {totalWeightKn.toFixed(2)} kN{' '}
              <span className="text-[10px] text-on-surface-variant">
                ({Math.round(totalWeightN)} N)
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Configured Components */}
        <div className="bg-surface-container-low p-5 rounded-xl border border-outline-variant/30 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant text-[11px]">
            <span>CONFIGURED COMPONENTS</span>
            <Package className="w-4 h-4 text-secondary-fixed" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-on-surface">
              {components.length}{' '}
              <span className="text-sm font-normal text-on-surface-variant">
                {components.length === 1 ? 'Element' : 'Elements'}
              </span>
            </div>
            <div className="text-xs text-on-surface-variant mt-1">
              {components.length > 0 ? (
                <span>
                  <span className="text-secondary-fixed font-semibold">{activeMassCount}</span> active with mass &gt; 0 kg
                </span>
              ) : (
                <span className="text-amber-300">No load elements configured</span>
              )}
            </div>
          </div>
        </div>

        {/* Card 3: Chassis Dimensions */}
        <div className="bg-surface-container-low p-5 rounded-xl border border-outline-variant/30 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant text-[11px]">
            <span>CHASSIS DIMENSIONS</span>
            <Ruler className="w-4 h-4 text-secondary-fixed" />
          </div>
          <div className="mt-3">
            <div className="text-xl font-bold text-on-surface">
              {chassis.length} × {chassis.width}{' '}
              <span className="text-xs font-normal text-on-surface-variant">mm</span>
            </div>
            <div className="text-[11px] text-on-surface-variant mt-1 space-y-0.5">
              <div>
                WB: <span className="text-secondary-fixed font-semibold">{chassis.wheelbase}</span> mm
              </div>
              <div>
                Track F/R: {chassis.trackF} / {chassis.trackR} mm
              </div>
            </div>
          </div>
        </div>

        {/* Card 4: Calculated Centre of Gravity */}
        <div className="bg-surface-container-low p-5 rounded-xl border border-outline-variant/30 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-on-surface-variant text-[11px]">
            <span>CENTRE OF GRAVITY</span>
            <Compass className="w-4 h-4 text-secondary-fixed" />
          </div>
          <div className="mt-3">
            {hasValidCalculation ? (
              <>
                <div className="text-2xl font-bold text-secondary-fixed">
                  X: {Math.round(cg.x)}{' '}
                  <span className="text-sm font-normal text-on-surface-variant">mm</span>
                </div>
                <div className="text-[11px] text-on-surface-variant mt-1">
                  Y: {cg.y >= 0 ? `+${Math.round(cg.y)}` : Math.round(cg.y)} mm ({cgBiasLabel})
                </div>
                <div className="text-[10px] text-on-surface-variant/80 mt-0.5">
                  {wheelbasePct.toFixed(1)}% of wheelbase behind front axle
                </div>
              </>
            ) : (
              <>
                <div className="text-xl font-bold text-on-surface-variant">N/A</div>
                <div className="text-[11px] text-amber-300 mt-1">
                  Requires valid mass &amp; wheelbase
                </div>
              </>
            )}
          </div>
        </div>

        {/* Card 5: Front & Rear Axle Distribution */}
        <div className="bg-surface-container-low p-5 rounded-xl border border-outline-variant/30 shadow-lg flex flex-col justify-between sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-on-surface-variant text-[11px]">
            <span>AXLE LOAD SPLIT</span>
            <Layers className="w-4 h-4 text-secondary-fixed" />
          </div>
          <div className="mt-3">
            {hasValidCalculation ? (
              <>
                <div className="text-lg font-bold text-on-surface flex items-baseline justify-between">
                  <span>
                    {axleReactions.frontPct.toFixed(1)}%{' '}
                    <span className="text-xs font-normal text-cyan-400">Front</span>
                  </span>
                  <span className="text-xs text-on-surface-variant">/</span>
                  <span>
                    {axleReactions.rearPct.toFixed(1)}%{' '}
                    <span className="text-xs font-normal text-indigo-400">Rear</span>
                  </span>
                </div>
                <div className="w-full bg-surface-container-highest h-2 rounded-full overflow-hidden mt-2 flex">
                  <div
                    style={{ width: `${Math.max(0, Math.min(100, axleReactions.frontPct))}%` }}
                    className="bg-cyan-400 h-full"
                  ></div>
                  <div
                    style={{ width: `${Math.max(0, Math.min(100, axleReactions.rearPct))}%` }}
                    className="bg-indigo-400 h-full"
                  ></div>
                </div>
                <div className="text-[10px] text-on-surface-variant mt-1.5 flex justify-between">
                  <span>{frontForceKn.toFixed(2)} kN F</span>
                  <span>{rearForceKn.toFixed(2)} kN R</span>
                </div>
              </>
            ) : (
              <>
                <div className="text-xl font-bold text-on-surface-variant">N/A</div>
                <div className="text-[11px] text-amber-300 mt-1">
                  No axle reaction calculated
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. ENGINEERING SUMMARY & VISUAL GEOMETRY                 */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Longitudinal/Lateral Load Distribution & 2D Chassis Preview */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/20 pb-3">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  Engineering Load Distribution Summary
                </h2>
                <p className="text-xs font-sans text-on-surface-variant mt-0.5">
                  Static longitudinal (Front/Rear), lateral (Left/Right), and 4-corner wheel reaction balance.
                </p>
              </div>
              <span className="text-xs text-secondary-fixed">
                g = 9.81 m/s²
              </span>
            </div>

            {hasValidCalculation ? (
              <>
                {/* Front / Rear & Left / Right Split Bars */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Front vs Rear Axle */}
                  <div className="bg-surface-container p-4 rounded-lg border border-outline-variant/20 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-on-surface">
                      <span>Front / Rear Axle Split</span>
                      <span className="text-secondary-fixed">{totalWeightKn.toFixed(2)} kN</span>
                    </div>
                    <div className="w-full bg-surface-container-highest h-3 rounded-full overflow-hidden flex">
                      <div
                        style={{ width: `${Math.max(0, Math.min(100, axleReactions.frontPct))}%` }}
                        className="bg-cyan-400 h-full"
                      />
                      <div
                        style={{ width: `${Math.max(0, Math.min(100, axleReactions.rearPct))}%` }}
                        className="bg-indigo-400 h-full"
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <div>
                        <span className="text-cyan-400 font-bold">
                          Front: {axleReactions.frontPct.toFixed(1)}%
                        </span>
                        <div className="text-on-surface-variant text-[10px]">
                          {frontForceKn.toFixed(2)} kN ({Math.round(axleReactions.frontForce)} N)
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-indigo-400 font-bold">
                          Rear: {axleReactions.rearPct.toFixed(1)}%
                        </span>
                        <div className="text-on-surface-variant text-[10px]">
                          {rearForceKn.toFixed(2)} kN ({Math.round(axleReactions.rearForce)} N)
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Left vs Right Track */}
                  <div className="bg-surface-container p-4 rounded-lg border border-outline-variant/20 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-on-surface">
                      <span>Left / Right Track Split</span>
                      <span className="text-on-surface-variant text-[10px]">
                        Δ {Math.abs(leftSideKn - rightSideKn).toFixed(2)} kN
                      </span>
                    </div>
                    <div className="w-full bg-surface-container-highest h-3 rounded-full overflow-hidden flex">
                      <div
                        style={{ width: `${Math.max(0, Math.min(100, leftPct))}%` }}
                        className="bg-emerald-400 h-full"
                      />
                      <div
                        style={{ width: `${Math.max(0, Math.min(100, rightPct))}%` }}
                        className="bg-sky-400 h-full"
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <div>
                        <span className="text-emerald-400 font-bold">
                          Left: {leftPct.toFixed(1)}%
                        </span>
                        <div className="text-on-surface-variant text-[10px]">
                          {leftSideKn.toFixed(2)} kN ({Math.round(leftSideN)} N)
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-sky-400 font-bold">
                          Right: {rightPct.toFixed(1)}%
                        </span>
                        <div className="text-on-surface-variant text-[10px]">
                          {rightSideKn.toFixed(2)} kN ({Math.round(rightSideN)} N)
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4-Corner Wheel Loads Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { code: 'FL', label: 'Front-Left', kn: flKn, n: wheelLoads.fl, pct: wheelLoads.flPct, accent: 'text-cyan-400' },
                    { code: 'FR', label: 'Front-Right', kn: frKn, n: wheelLoads.fr, pct: wheelLoads.frPct, accent: 'text-sky-400' },
                    { code: 'RL', label: 'Rear-Left', kn: rlKn, n: wheelLoads.rl, pct: wheelLoads.rlPct, accent: 'text-indigo-400' },
                    { code: 'RR', label: 'Rear-Right', kn: rrKn, n: wheelLoads.rr, pct: wheelLoads.rrPct, accent: 'text-violet-400' },
                  ].map((w) => (
                    <div
                      key={w.code}
                      className="bg-surface-container-high/50 p-3 rounded-lg border border-outline-variant/20"
                    >
                      <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
                        <span className="font-bold text-on-surface">{w.code}</span>
                        <span>{w.label}</span>
                      </div>
                      <div className="text-base font-bold text-white mt-1">
                        {w.kn.toFixed(2)}{' '}
                        <span className="text-[10px] font-normal text-on-surface-variant">kN</span>
                      </div>
                      <div className={`text-[11px] font-semibold ${w.accent}`}>
                        {w.pct.toFixed(1)}%
                      </div>
                      <div className="text-[10px] text-on-surface-variant">
                        {Math.round(w.n)} N
                      </div>
                    </div>
                  ))}
                </div>

                {/* Total Mass & CG Coordinate Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                  <div className="bg-surface-container px-3 py-2.5 rounded border border-outline-variant/20 flex justify-between items-center">
                    <span className="text-on-surface-variant">Total Mass</span>
                    <span className="font-bold text-on-surface">{totalMassKg.toFixed(1)} kg</span>
                  </div>
                  <div className="bg-surface-container px-3 py-2.5 rounded border border-outline-variant/20 flex justify-between items-center">
                    <span className="text-on-surface-variant">CG Longitudinal (X)</span>
                    <span className="font-bold text-secondary-fixed">{Math.round(cg.x)} mm</span>
                  </div>
                  <div className="bg-surface-container px-3 py-2.5 rounded border border-outline-variant/20 flex justify-between items-center">
                    <span className="text-on-surface-variant">CG Lateral (Y)</span>
                    <span className="font-bold text-secondary-fixed">
                      {cg.y >= 0 ? `+${Math.round(cg.y)}` : Math.round(cg.y)} mm
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-surface-container p-8 rounded-lg border border-dashed border-outline-variant/40 text-center space-y-3">
                <Compass className="w-8 h-8 text-on-surface-variant mx-auto opacity-70" />
                <div className="text-sm font-bold text-on-surface">
                  Static Load Distribution Unavailable
                </div>
                <p className="text-xs font-sans text-on-surface-variant max-w-md mx-auto">
                  Configure valid chassis dimensions and at least one component mass in Project Inputs to view front/rear axle reactions, left/right track split, and 4-corner wheel loads.
                </p>
                <button
                  onClick={() => onNavigate('inputs')}
                  className="px-4 py-2 bg-secondary-container text-on-secondary-container text-xs font-bold rounded-lg hover:brightness-110 transition-all cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5" /> Open Project Inputs
                </button>
              </div>
            )}
          </div>

          {/* Reuse existing live 2D chassis geometry & CG plan view */}
          <ChassisPreview chassis={chassis} components={components} cg={cg} />
        </div>

        {/* Right: Wheel Reaction Chart & Component Mass Distribution */}
        <div className="xl:col-span-5 space-y-6">
          {/* Wheel Reactions Chart */}
          <div className="bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
              <span className="text-sm font-bold text-on-surface">
                4-Wheel Normal Reaction Chart
              </span>
              <span className="text-xs text-on-surface-variant">Static kN</span>
            </div>

            {hasValidCalculation ? (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={wheelDistributionChart}
                    margin={{ top: 10, right: 16, left: -8, bottom: 5 }}
                  >
                    <XAxis
                      dataKey="name"
                      stroke="#909097"
                      tick={{ fill: '#d8e3fb', fontSize: 11 }}
                    />
                    <YAxis
                      unit=" kN"
                      stroke="#909097"
                      tick={{ fill: '#d8e3fb', fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111c2d',
                        borderColor: '#45464d',
                        borderRadius: '8px',
                        color: '#d8e3fb',
                        fontSize: '11px',
                      }}
                      formatter={(val: number, _name: string, props: any) => [
                        `${val} kN (${props.payload.pct}%)`,
                        props.payload.label,
                      ]}
                    />
                    <Bar isAnimationActive={false} dataKey="forceKn" radius={[6, 6, 0, 0]}>
                      {wheelDistributionChart.map((entry, idx) => (
                        <Cell key={`wheel-bar-${idx}`} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-56 flex flex-col items-center justify-center bg-surface-container rounded-lg border border-dashed border-outline-variant/40 text-center p-4 space-y-2">
                <LineChart className="w-7 h-7 text-on-surface-variant opacity-60" />
                <div className="text-xs text-on-surface-variant">
                  No reaction chart data until valid loads are configured.
                </div>
              </div>
            )}
          </div>

          {/* Configured Components Mass Breakdown */}
          <div className="bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
              <div>
                <h2 className="text-sm font-bold text-on-surface">Component Mass Breakdown</h2>
                <p className="text-[11px] font-sans text-on-surface-variant mt-0.5">
                  Active payload elements relative to Front Axle (X=0) and Centerline (Y=0)
                </p>
              </div>
              <button
                onClick={() => onNavigate('inputs')}
                className="text-xs text-secondary-fixed hover:underline cursor-pointer shrink-0"
              >
                Edit Matrix
              </button>
            </div>

            {sortedComponents.length > 0 ? (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {sortedComponents.map((comp) => {
                  const pct = totalMassKg > 0 ? (comp.mass / totalMassKg) * 100 : 0;
                  return (
                    <div
                      key={comp.id}
                      className="bg-surface-container p-3 rounded-lg border border-outline-variant/20 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 font-semibold text-on-surface truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: comp.color || '#ff7849' }}
                          />
                          <span className="truncate">{comp.name || 'Unnamed Component'}</span>
                        </div>
                        <div className="text-right shrink-0 ml-2">
                          <span className="font-bold text-white">{comp.mass.toFixed(1)} kg</span>
                          <span className="text-[10px] text-secondary-fixed ml-1.5">
                            ({pct.toFixed(1)}%)
                          </span>
                        </div>
                      </div>

                      <div className="w-full bg-surface-container-highest h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-secondary-container h-full"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>

                      <div className="flex justify-between text-[10px] text-on-surface-variant">
                        <span>X: {comp.x} mm</span>
                        <span>Y: {comp.y >= 0 ? `+${comp.y}` : comp.y} mm</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-surface-container p-6 rounded-lg border border-dashed border-outline-variant/40 text-center space-y-2.5">
                <Package className="w-7 h-7 text-on-surface-variant mx-auto opacity-60" />
                <div className="text-xs font-bold text-on-surface">No Components Configured</div>
                <p className="text-[11px] font-sans text-on-surface-variant">
                  Add drivetrain, battery, driver, or chassis subsystems to calculate load distribution.
                </p>
                <button
                  onClick={() => onNavigate('inputs')}
                  className="px-3 py-1.5 bg-surface-container-highest text-secondary-fixed hover:bg-surface-bright rounded text-xs cursor-pointer"
                >
                  + Add Components
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 4. PROJECT STATUS DETAILS & QUICK ACTIONS HUB            */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Project & Validation Readiness */}
        <div className="bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
            <span className="text-sm font-bold text-on-surface">
              Project &amp; Calculation Status
            </span>
            <span className="text-[11px] text-secondary-fixed">Live State</span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-3 bg-surface-container rounded-lg border border-outline-variant/20">
              <span className="text-on-surface-variant">Active Project</span>
              <span className="font-bold text-on-surface">{project?.name || 'EV Chassis'}</span>
            </div>

            <div className="flex items-center justify-between p-3 bg-surface-container rounded-lg border border-outline-variant/20">
              <span className="text-on-surface-variant">Chassis Geometry</span>
              <span
                className={`font-bold ${
                  chassisStatus.tone === 'success'
                    ? 'text-emerald-400'
                    : chassisStatus.tone === 'warning'
                    ? 'text-amber-400'
                    : 'text-error'
                }`}
              >
                {chassisStatus.label} (OH F/R: {chassis.ohF}/{chassis.ohR} mm)
              </span>
            </div>

            <div className="flex items-center justify-between p-3 bg-surface-container rounded-lg border border-outline-variant/20">
              <span className="text-on-surface-variant">Component Load Matrix</span>
              <span
                className={`font-bold ${
                  componentValidation.isValid ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {componentValidation.isValid
                  ? `Valid (${components.length} elements, ${totalMassKg.toFixed(1)} kg)`
                  : 'Incomplete / Invalid'}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 bg-surface-container rounded-lg border border-outline-variant/20">
              <span className="text-on-surface-variant">Static Equilibrium (ΣFz = 0)</span>
              <span
                className={`font-bold ${
                  !hasValidCalculation
                    ? 'text-on-surface-variant'
                    : equilibrium.isValid
                    ? 'text-emerald-400'
                    : 'text-error'
                }`}
              >
                {!hasValidCalculation
                  ? 'Not Computed'
                  : equilibrium.isValid
                  ? `Verified (${equilibrium.errorPct.toFixed(4)}% error)`
                  : 'Imbalance / Wheel Lift'}
              </span>
            </div>
          </div>
        </div>

        {/* Quick Actions Grid */}
        <div className="bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
            <span className="text-sm font-bold text-on-surface">Quick Engineering Actions</span>
            <span className="text-[11px] text-on-surface-variant">Workspace Shortcuts</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {quickActions.map((action) => (
              <button
                key={action.view}
                onClick={() => onNavigate(action.view)}
                className={`p-4 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 group ${
                  action.primary
                    ? 'bg-secondary-container/15 border-secondary-container/50 hover:bg-secondary-container/25'
                    : 'bg-surface-container border-outline-variant/30 hover:bg-surface-container-high hover:border-secondary-fixed/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`p-2 rounded-lg ${
                      action.primary
                        ? 'bg-secondary-container text-on-secondary-container'
                        : 'bg-surface-container-high text-secondary-fixed'
                    }`}
                  >
                    {action.icon}
                  </span>
                  <ArrowRight className="w-4 h-4 text-on-surface-variant group-hover:text-secondary-fixed group-hover:translate-x-0.5 transition-all" />
                </div>

                <div>
                  <div className="text-xs font-bold text-on-surface group-hover:text-secondary-fixed transition-colors">
                    {action.title}
                  </div>
                  <div className="text-[11px] font-sans text-on-surface-variant mt-1 leading-snug">
                    {action.subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
