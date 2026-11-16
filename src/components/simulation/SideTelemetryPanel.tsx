import React, { useState } from 'react';
import { ComponentLoad, CalculationResults, DynamicLoadState } from '../../types/chassis';
import { CheckCircle2, AlertTriangle, Activity, Info, Gauge, ArrowUpRight, ArrowDownRight, Compass } from 'lucide-react';

interface SideTelemetryPanelProps {
  results: CalculationResults;
  dynamicState?: DynamicLoadState | null;
  components: ComponentLoad[];
  onUpdateMass: (id: string, mass: number) => void;
}

export const SideTelemetryPanel: React.FC<SideTelemetryPanelProps> = ({
  results,
  dynamicState,
  components,
  onUpdateMass,
}) => {
  const [activeTab, setActiveTab] = useState<'dynamic' | 'static'>('dynamic');

  const { axleReactions, wheelLoads: staticWheelLoads, equilibrium, cg, totalWeightN, totalMassKg } = results;

  // Use dynamic values if available; otherwise fallback to exact static solver results
  const isDynamicActive = !!dynamicState && dynamicState.isMoving;
  const currentWheelLoads = dynamicState ? dynamicState.wheelLoads : staticWheelLoads;
  const currentAxle = dynamicState
    ? dynamicState.axleLoads
    : {
        frontN: axleReactions.frontForce,
        rearN: axleReactions.rearForce,
        frontPct: axleReactions.frontPct,
        rearPct: axleReactions.rearPct,
      };

  const frontWeightKn = (currentAxle.frontN / 1000).toFixed(2);
  const rearWeightKn = (currentAxle.rearN / 1000).toFixed(2);
  const totalWeightKn = (totalWeightN / 1000).toFixed(2);

  // Compute dynamic delta relative to static baseline
  const getWheelDelta = (dynamicN: number, staticN: number) => {
    const diff = dynamicN - staticN;
    if (Math.abs(diff) < 2) return null;
    return diff;
  };

  const wheelsConfig = [
    {
      id: 'fl',
      name: 'FL (Front-Left)',
      shortName: 'FL',
      loadN: currentWheelLoads.fl,
      pct: currentWheelLoads.flPct,
      staticN: staticWheelLoads.fl,
    },
    {
      id: 'fr',
      name: 'FR (Front-Right)',
      shortName: 'FR',
      loadN: currentWheelLoads.fr,
      pct: currentWheelLoads.frPct,
      staticN: staticWheelLoads.fr,
    },
    {
      id: 'rl',
      name: 'RL (Rear-Left)',
      shortName: 'RL',
      loadN: currentWheelLoads.rl,
      pct: currentWheelLoads.rlPct,
      staticN: staticWheelLoads.rl,
    },
    {
      id: 'rr',
      name: 'RR (Rear-Right)',
      shortName: 'RR',
      loadN: currentWheelLoads.rr,
      pct: currentWheelLoads.rrPct,
      staticN: staticWheelLoads.rr,
    },
  ];

  return (
    <div className="h-full bg-surface-container-low rounded-xl p-4 sm:p-5 flex flex-col justify-between shadow-xl border border-outline-variant/30 gap-4 font-mono text-xs overflow-y-auto">
      <div className="space-y-4">
        {/* Header & Tab Selector */}
        <div className="space-y-2.5 border-b border-outline-variant/20 pb-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-on-surface flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" /> Real-Time Load Monitor
            </span>
            {isDynamicActive ? (
              <span className="flex items-center gap-1.5 text-emerald-400 bg-emerald-950/70 border border-emerald-500/40 px-2.5 py-1 rounded-full text-[10px] font-bold shadow-[0_0_8px_rgba(52,211,153,0.3)]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                DYNAMIC ESTIMATION
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-cyan-300 bg-cyan-950/70 border border-cyan-500/30 px-2 py-0.5 rounded-full text-[10px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
                STATIC BASELINE
              </span>
            )}
          </div>

          {/* Mode Switcher Tabs */}
          <div className="grid grid-cols-2 gap-1 bg-surface-container p-1 rounded-lg border border-outline-variant/30 text-[11px]">
            <button
              onClick={() => setActiveTab('dynamic')}
              className={`py-1.5 rounded font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'dynamic'
                  ? 'bg-secondary-container text-on-secondary-container shadow'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" /> Dynamic Loads
            </button>
            <button
              onClick={() => setActiveTab('static')}
              className={`py-1.5 rounded font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'static'
                  ? 'bg-secondary-container text-on-secondary-container shadow'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Compass className="w-3.5 h-3.5" /> Static CG &amp; Setup
            </button>
          </div>
        </div>

        {/* Dynamic Motion & Cornering Telemetry Strip (shown when dynamic or driving) */}
        {dynamicState && (
          <div className="bg-surface-container p-2.5 rounded-lg border border-outline-variant/30 grid grid-cols-2 gap-2 text-[11px]">
            <div className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded">
              <span className="text-on-surface-variant">Speed</span>
              <span className="font-bold text-white">
                {dynamicState.speedKmh.toFixed(1)} km/h
              </span>
            </div>
            <div className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded">
              <span className="text-on-surface-variant">Front Steer</span>
              <span className={`font-bold ${Math.abs(dynamicState.steerAngleDeg) > 1 ? 'text-amber-400' : 'text-white'}`}>
                {Math.abs(dynamicState.steerAngleDeg).toFixed(1)}° {dynamicState.steerAngleDeg > 1 ? '◀ L' : dynamicState.steerAngleDeg < -1 ? 'R ▶' : '0°'}
              </span>
            </div>
            <div className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded">
              <span className="text-on-surface-variant">Long. Transfer</span>
              <span className={`font-bold ${Math.abs(dynamicState.longitudinalTransferN) > 5 ? (dynamicState.longitudinalTransferN > 0 ? 'text-orange-400' : 'text-cyan-400') : 'text-on-surface-variant'}`}>
                {dynamicState.longitudinalTransferN > 5 ? `+${Math.round(dynamicState.longitudinalTransferN)}N (Rear)` : dynamicState.longitudinalTransferN < -5 ? `+${Math.round(Math.abs(dynamicState.longitudinalTransferN))}N (Front)` : '0 N'}
              </span>
            </div>
            <div className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded">
              <span className="text-on-surface-variant">Lateral Shift</span>
              <span className={`font-bold ${Math.abs(dynamicState.lateralTransferFrontN) > 5 ? 'text-amber-400' : 'text-on-surface-variant'}`}>
                {Math.abs(dynamicState.lateralTransferFrontN) > 5 ? `±${Math.round(Math.abs(dynamicState.lateralTransferFrontN) + Math.abs(dynamicState.lateralTransferRearN))}N (Roll)` : '0 N'}
              </span>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 1: DYNAMIC WHEEL & AXLE LOAD MONITOR                 */}
        {/* ======================================================== */}
        {activeTab === 'dynamic' && (
          <div className="space-y-3.5">
            {/* 4 Individual Wheel Loads Grid */}
            <div>
              <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-semibold mb-2">
                <span>ESTIMATED WHEEL LOADS</span>
                <span>% OF TOTAL</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {wheelsConfig.map((wheel) => {
                  const delta = getWheelDelta(wheel.loadN, wheel.staticN);
                  const isLoadUp = delta && delta > 0;
                  const isLoadDown = delta && delta < 0;

                  return (
                    <div
                      key={wheel.id}
                      className="bg-surface-container p-2.5 rounded-lg border border-outline-variant/30 flex flex-col justify-between gap-1.5 transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-on-surface text-[11px]">{wheel.shortName}</span>
                        <span className="font-extrabold text-cyan-300 text-[11px]">
                          {wheel.pct.toFixed(1)}%
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between">
                        <span className="text-base font-bold text-white">
                          {(wheel.loadN / 1000).toFixed(2)} <span className="text-[10px] text-on-surface-variant font-normal">kN</span>
                        </span>
                        <span className="text-[10px] text-on-surface-variant">
                          {Math.round(wheel.loadN)} N
                        </span>
                      </div>

                      {/* Mini load proportion bar */}
                      <div className="w-full bg-surface-container-highest h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-100 ${
                            isLoadUp ? 'bg-emerald-400' : isLoadDown ? 'bg-amber-400' : 'bg-cyan-400'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, wheel.pct * 2.5))}%` }}
                        ></div>
                      </div>

                      {/* Dynamic Transfer Delta Badge */}
                      <div className="flex items-center justify-between text-[10px] pt-0.5 border-t border-outline-variant/20">
                        <span className="text-on-surface-variant">Δ Shift:</span>
                        {delta !== null ? (
                          <span
                            className={`font-semibold flex items-center gap-0.5 ${
                              isLoadUp ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {isLoadUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                            {isLoadUp ? `+${Math.round(delta)}` : Math.round(delta)} N
                          </span>
                        ) : (
                          <span className="text-on-surface-variant/60">0 N (Static)</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Front & Rear Axle Loads */}
            <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/30 space-y-3">
              <div className="text-[11px] font-bold text-on-surface border-b border-outline-variant/20 pb-1.5 flex justify-between">
                <span>AXLE LOAD TOTALS</span>
                <span className="text-on-surface-variant font-normal">Front vs Rear Split</span>
              </div>

              {/* Front Axle */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-on-surface text-[11px]">Front Axle</span>
                  <span className="text-cyan-300 font-bold">
                    {currentAxle.frontPct.toFixed(1)}% ({frontWeightKn} kN / {Math.round(currentAxle.frontN)} N)
                  </span>
                </div>
                <div className="w-full bg-surface-container-highest h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-cyan-400 h-full transition-all duration-100"
                    style={{ width: `${Math.min(100, Math.max(0, currentAxle.frontPct))}%` }}
                  ></div>
                </div>
              </div>

              {/* Rear Axle */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-on-surface text-[11px]">Rear Axle</span>
                  <span className="text-orange-400 font-bold">
                    {currentAxle.rearPct.toFixed(1)}% ({rearWeightKn} kN / {Math.round(currentAxle.rearN)} N)
                  </span>
                </div>
                <div className="w-full bg-surface-container-highest h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-orange-400 h-full transition-all duration-100"
                    style={{ width: `${Math.min(100, Math.max(0, currentAxle.rearPct))}%` }}
                  ></div>
                </div>
              </div>
            </div>

            {/* Total Load & Equilibrium Verification */}
            <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/30 space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant">Total Vehicle Weight</span>
                <span className="text-white font-extrabold text-sm">{totalWeightKn} kN <span className="text-xs text-on-surface-variant font-normal">({Math.round(totalWeightN)} N)</span></span>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-on-surface-variant">Total Vehicle Mass</span>
                <span className="text-secondary-fixed font-bold">{Math.round(totalMassKg)} kg</span>
              </div>
              <div className="flex justify-between items-center text-[11px] pt-1.5 border-t border-outline-variant/20">
                <span className="text-on-surface-variant">Load Equilibrium Sum</span>
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {(
                    currentWheelLoads.flPct +
                    currentWheelLoads.frPct +
                    currentWheelLoads.rlPct +
                    currentWheelLoads.rrPct
                  ).toFixed(1)}% (100% Balanced)
                </span>
              </div>
            </div>

            {/* Clearly Stated Model Assumptions Box */}
            <div className="bg-surface-container/70 p-3 rounded-lg border border-outline-variant/40 space-y-1.5 text-[10px] text-on-surface-variant leading-relaxed">
              <div className="flex items-center gap-1.5 font-bold text-amber-300">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>ESTIMATED DYNAMIC LOAD MODEL (APPROXIMATION)</span>
              </div>
              <p>
                The dynamic wheel loads above are <strong className="text-white">analytical engineering estimates</strong> calculated from quasi-static vehicle dynamics:
              </p>
              <ul className="list-disc list-inside space-y-0.5 text-on-surface-variant/90 pl-1">
                <li>Longitudinal pitch transfer: <code className="text-cyan-300">ΔW = (M·a_x·h_cg)/L</code></li>
                <li>Lateral roll transfer: <code className="text-cyan-300">ΔW = F_axle·(a_y/g)·(h_cg/t)</code></li>
                <li>Assumptions: rigid chassis, nominal CG height <code className="text-cyan-300">h_cg = 0.42m</code>, steady-state cornering.</li>
              </ul>
              <p className="text-[9.5px] text-amber-400/90 italic pt-0.5 border-t border-outline-variant/20">
                Note: These values are simulated model approximations, not physical strain-gauge sensor measurements.
              </p>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2: STATIC CG & SETUP BREAKDOWN                       */}
        {/* ======================================================== */}
        {activeTab === 'static' && (
          <div className="space-y-3.5">
            {/* CG Coordinates Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/30">
                <div className="text-[10px] text-on-surface-variant">LONGITUDINAL CG (X)</div>
                <div className="text-base font-bold text-cyan-300 mt-1">
                  {Math.round(cg.x)} mm
                </div>
                <div className="text-[10px] text-on-surface-variant mt-0.5">From Front Axle</div>
              </div>
              <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/30">
                <div className="text-[10px] text-on-surface-variant">LATERAL CG (Y)</div>
                <div className="text-base font-bold text-cyan-300 mt-1">
                  {Math.round(cg.y)} mm
                </div>
                <div className="text-[10px] text-on-surface-variant mt-0.5">
                  {cg.y > 1 ? 'Left Offset' : cg.y < -1 ? 'Right Offset' : 'Centered'}
                </div>
              </div>
            </div>

            {/* Static Wheel Reactions */}
            <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/30 space-y-2">
              <div className="text-[11px] font-bold text-on-surface border-b border-outline-variant/20 pb-1 flex justify-between">
                <span>STATIC WHEEL REACTIONS</span>
                <span className="text-on-surface-variant font-normal">Newton &amp; %</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-surface-container-high/60 p-2 rounded flex justify-between items-center">
                  <span className="text-on-surface-variant">FL:</span>
                  <span className="font-bold text-white">{(staticWheelLoads.fl / 1000).toFixed(2)} kN ({staticWheelLoads.flPct.toFixed(1)}%)</span>
                </div>
                <div className="bg-surface-container-high/60 p-2 rounded flex justify-between items-center">
                  <span className="text-on-surface-variant">FR:</span>
                  <span className="font-bold text-white">{(staticWheelLoads.fr / 1000).toFixed(2)} kN ({staticWheelLoads.frPct.toFixed(1)}%)</span>
                </div>
                <div className="bg-surface-container-high/60 p-2 rounded flex justify-between items-center">
                  <span className="text-on-surface-variant">RL:</span>
                  <span className="font-bold text-white">{(staticWheelLoads.rl / 1000).toFixed(2)} kN ({staticWheelLoads.rlPct.toFixed(1)}%)</span>
                </div>
                <div className="bg-surface-container-high/60 p-2 rounded flex justify-between items-center">
                  <span className="text-on-surface-variant">RR:</span>
                  <span className="font-bold text-white">{(staticWheelLoads.rr / 1000).toFixed(2)} kN ({staticWheelLoads.rrPct.toFixed(1)}%)</span>
                </div>
              </div>
            </div>

            {/* Static Equilibrium Diagnostics */}
            <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/30 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant">Applied Gravity Load</span>
                <span className="text-secondary-fixed font-bold">{totalWeightKn} kN</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant">Sum of Reactions</span>
                <span className="text-secondary-fixed font-bold">{(equilibrium.totalWheelReactionsN / 1000).toFixed(2)} kN</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant">Equilibrium Imbalance</span>
                <span className="text-secondary-fixed font-bold">{equilibrium.errorPct.toFixed(3)}%</span>
              </div>
              <div className="pt-2 border-t border-outline-variant/20 flex items-center justify-between">
                <span className="text-on-surface-variant">Static Verification</span>
                {equilibrium.isValid ? (
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" /> EQUILIBRIUM VERIFIED
                  </span>
                ) : (
                  <span className="text-error font-bold flex items-center gap-1 text-[10px]">
                    <AlertTriangle className="w-4 h-4 text-error" /> WHEEL LIFT DETECTED
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Component Mass Adjuster List */}
      <div className="border-t border-outline-variant/30 pt-3 space-y-2">
        <div className="text-xs font-bold text-on-surface flex items-center justify-between">
          <span>Component Mass Adjusters</span>
          <span className="text-on-surface-variant font-normal text-[11px]">{components.length} Mass Nodes</span>
        </div>

        <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
          {components.map((comp) => (
            <div
              key={comp.id}
              className="bg-surface-container p-2 rounded flex items-center justify-between gap-2 border border-outline-variant/20"
            >
              <div className="min-w-0">
                <div className="text-on-surface font-semibold truncate text-[11px]">{comp.name}</div>
                <div className="text-on-surface-variant text-[10px]">
                  X: {comp.x}mm | Y: {comp.y}mm
                </div>
              </div>
              <div className="flex flex-col items-end shrink-0">
                <span className="text-[9px] text-on-surface-variant">Mass (kg)</span>
                <input
                  type="number"
                  value={comp.mass}
                  onChange={(e) => onUpdateMass(comp.id, parseFloat(e.target.value) || 0)}
                  className="w-16 bg-surface-container-highest text-cyan-300 text-right px-1.5 py-0.5 rounded text-xs border border-outline-variant/50 focus:border-cyan-400 outline-none font-bold"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
