import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, ContactShadows, Html } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { ChassisParameters, ComponentLoad, CalculationResults } from '../../types/chassis';
import { ProceduralEVChassis } from '../simulation/ProceduralEVChassis';
import { DimensionLines3D } from '../simulation/DimensionLines3D';
import { CGMarker3D } from '../simulation/CGMarker3D';
import { validateChassisParameters } from '../../physics/validator';
import { getComponentDisplayColor } from '../../utils/componentColors';
import {
  Box,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
  Package,
  PanelRightClose,
  PanelRightOpen,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Compass,
  MousePointerClick,
} from 'lucide-react';

export type CADCameraPreset = 'isometric' | 'top' | 'front' | 'side';

interface CameraCommand {
  type: 'preset' | 'fit' | 'reset';
  preset: CADCameraPreset;
  nonce: number;
}

interface ChassisCADWorkspace3DProps {
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
}

/**
 * CAD Camera & Fit-to-Screen Controller.
 * Preserves manual orbit/pan/zoom while editing geometry; only repositions when triggered by toolbar commands.
 */
const CADCameraController: React.FC<{
  chassis: ChassisParameters;
  cameraCommand: CameraCommand;
  controlsRef: React.RefObject<OrbitControlsImpl>;
}> = ({ chassis, cameraCommand, controlsRef }) => {
  const { camera, size } = useThree();
  const hasInitialized = useRef(false);

  const L = (chassis.wheelbase > 0 ? chassis.wheelbase : 2650) / 1000;
  const Wf = (chassis.trackF > 0 ? chassis.trackF : 1580) / 1000;
  const Wr = (chassis.trackR > 0 ? chassis.trackR : 1580) / 1000;
  const totalLength = (chassis.length > 0 ? chassis.length : 4200) / 1000;
  const totalWidth = (chassis.width > 0 ? chassis.width : 1900) / 1000;
  const ohF = (typeof chassis.ohF === 'number' && chassis.ohF >= 0 ? chassis.ohF : 850) / 1000;
  const ohR = (typeof chassis.ohR === 'number' && chassis.ohR >= 0 ? chassis.ohR : 700) / 1000;

  const zFrontBumper = -ohF;
  const zRearBumper = L + ohR;
  const zCenter = (zFrontBumper + zRearBumper) / 2;
  const boundZ = Math.max(totalLength, zRearBumper - zFrontBumper) + 1.8;
  const boundX = Math.max(totalWidth, Wf, Wr) + 1.8;

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const fovRad = (((camera as THREE.PerspectiveCamera).fov || 42) * Math.PI) / 180;
    const halfSpan = Math.max(boundZ / 2, boundX / (2 * Math.max(0.6, aspect)));
    const fitDist = Math.max(3.6, (halfSpan / Math.tan(fovRad / 2)) * 1.15);

    const target = new THREE.Vector3(0, cameraCommand.preset === 'top' ? 0 : 0.24, zCenter);

    if (cameraCommand.type === 'fit' && hasInitialized.current && controlsRef.current) {
      // Preserve viewing direction while framing entire chassis cleanly
      const dir = camera.position.clone().sub(controlsRef.current.target);
      if (dir.lengthSq() < 0.001) {
        dir.set(1, 0.65, 1);
      }
      dir.normalize();
      camera.position.copy(target).addScaledVector(dir, fitDist);
      controlsRef.current.target.copy(target);
      controlsRef.current.update();
      return;
    }

    hasInitialized.current = true;
    const preset = cameraCommand.type === 'reset' ? 'isometric' : cameraCommand.preset;

    if (preset === 'isometric') {
      camera.position.set(fitDist * 0.68, fitDist * 0.44, zCenter + fitDist * 0.62);
    } else if (preset === 'top') {
      camera.position.set(0, fitDist * 1.1, zCenter + 0.001);
    } else if (preset === 'front') {
      camera.position.set(0, 0.55, zFrontBumper - fitDist * 0.88);
    } else if (preset === 'side') {
      camera.position.set(fitDist * 0.95, 0.48, zCenter);
    }

    if (controlsRef.current) {
      controlsRef.current.target.copy(target);
      controlsRef.current.update();
    } else {
      camera.lookAt(target);
    }
    // Intentionally trigger only on explicit camera commands (not every dimension keystroke)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraCommand]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={true}
      enableRotate={true}
      enableZoom={true}
      screenSpacePanning={true}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
      enableDamping
      dampingFactor={0.07}
      maxPolarAngle={Math.PI / 2 - 0.01}
      minDistance={1.0}
      maxDistance={32.0}
    />
  );
};

/**
 * 3D Engineering Coordinate Axes matching physics conventions at Datum Origin (X=0 Front Axle, Y=0 Centerline)
 */
const CADCoordinateAxes: React.FC = () => {
  const axisLen = 0.72;
  return (
    <group position={[0, 0.012, 0]}>
      {/* Datum Origin Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.075, 0.095, 32]} />
        <meshBasicMaterial color="#00e3fd" side={THREE.DoubleSide} />
      </mesh>

      {/* +X Longitudinal Rearward (3D +Z) */}
      <group>
        <mesh position={[0, 0, axisLen / 2]}>
          <boxGeometry args={[0.014, 0.014, axisLen]} />
          <meshBasicMaterial color="#f97316" />
        </mesh>
        <mesh position={[0, 0, axisLen]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.036, 0.09, 12]} />
          <meshBasicMaterial color="#f97316" />
        </mesh>
        <Html position={[0, 0.08, axisLen + 0.14]} center zIndexRange={[20, 0]} className="pointer-events-none select-none">
          <span className="text-[10px] font-mono font-bold text-orange-300 bg-slate-950/90 border border-orange-500/60 px-1.5 py-0.5 rounded whitespace-nowrap">
            +X (Long.)
          </span>
        </Html>
      </group>

      {/* +Y Lateral Leftward (3D +X) */}
      <group>
        <mesh position={[axisLen / 2, 0, 0]}>
          <boxGeometry args={[axisLen, 0.014, 0.014]} />
          <meshBasicMaterial color="#34d399" />
        </mesh>
        <mesh position={[axisLen, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.036, 0.09, 12]} />
          <meshBasicMaterial color="#34d399" />
        </mesh>
        <Html position={[axisLen + 0.18, 0.08, 0]} center zIndexRange={[20, 0]} className="pointer-events-none select-none">
          <span className="text-[10px] font-mono font-bold text-emerald-300 bg-slate-950/90 border border-emerald-500/60 px-1.5 py-0.5 rounded whitespace-nowrap">
            +Y (Left)
          </span>
        </Html>
      </group>

      {/* +Z Vertical Upward (3D +Y) */}
      <group>
        <mesh position={[0, axisLen / 2, 0]}>
          <boxGeometry args={[0.014, axisLen, 0.014]} />
          <meshBasicMaterial color="#00e3fd" />
        </mesh>
        <mesh position={[0, axisLen, 0]}>
          <coneGeometry args={[0.036, 0.09, 12]} />
          <meshBasicMaterial color="#00e3fd" />
        </mesh>
        <Html position={[0, axisLen + 0.12, 0]} center zIndexRange={[20, 0]} className="pointer-events-none select-none">
          <span className="text-[10px] font-mono font-bold text-cyan-300 bg-slate-950/90 border border-cyan-500/60 px-1.5 py-0.5 rounded whitespace-nowrap">
            +Z (Up)
          </span>
        </Html>
      </group>
    </group>
  );
};

/**
 * CAD Footprint Envelope Wireframe & Axle Datum Planes (Cyan highlights)
 */
const CADEnvelopeOverlay: React.FC<{ chassis: ChassisParameters }> = ({ chassis }) => {
  const L = (chassis.wheelbase > 0 ? chassis.wheelbase : 2650) / 1000;
  const totalLength = (chassis.length > 0 ? chassis.length : 4200) / 1000;
  const totalWidth = (chassis.width > 0 ? chassis.width : 1900) / 1000;
  const ohF = (typeof chassis.ohF === 'number' && chassis.ohF >= 0 ? chassis.ohF : 850) / 1000;
  const ohR = (typeof chassis.ohR === 'number' && chassis.ohR >= 0 ? chassis.ohR : 700) / 1000;
  const zCenter = (-ohF + L + ohR) / 2;

  const boxGeometry = useMemo(
    () => new THREE.BoxGeometry(totalWidth, 0.02, totalLength),
    [totalWidth, totalLength]
  );
  const edgesGeometry = useMemo(() => new THREE.EdgesGeometry(boxGeometry), [boxGeometry]);

  useEffect(() => {
    return () => {
      boxGeometry.dispose();
      edgesGeometry.dispose();
    };
  }, [boxGeometry, edgesGeometry]);

  return (
    <group>
      {/* Overall Chassis Boundary Wireframe at Ground Datum */}
      <lineSegments geometry={edgesGeometry} position={[0, 0.015, zCenter]}>
        <lineBasicMaterial color="#00e3fd" transparent opacity={0.55} />
      </lineSegments>

      {/* Front Axle Datum Line (X_phys = 0) */}
      <mesh position={[0, 0.012, 0]}>
        <boxGeometry args={[totalWidth + 0.35, 0.005, 0.012]} />
        <meshBasicMaterial color="#00e3fd" transparent opacity={0.55} />
      </mesh>

      {/* Rear Axle Datum Line (X_phys = L) */}
      <mesh position={[0, 0.012, L]}>
        <boxGeometry args={[totalWidth + 0.35, 0.005, 0.012]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.55} />
      </mesh>

      {/* Longitudinal Centerline Datum (Y_phys = 0) */}
      <mesh position={[0, 0.011, zCenter]}>
        <boxGeometry args={[0.008, 0.004, totalLength + 0.35]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.35} />
      </mesh>
    </group>
  );
};

/**
 * Interactive 3D CAD Component Markers with Selection Highlights & Coordinate Trace Guides
 */
const CADComponents3D: React.FC<{
  components: ComponentLoad[];
  selectedComponentId: string | null;
  onSelectComponent: (id: string) => void;
  showComponents: boolean;
}> = ({ components, selectedComponentId, onSelectComponent, showComponents }) => {
  if (!showComponents) return null;

  return (
    <group>
      {components.map((comp, idx) => {
        // Physics convention: 3D X = comp.y / 1000, 3D Z = comp.x / 1000
        const posX = (comp.y || 0) / 1000;
        const posZ = (comp.x || 0) / 1000;
        const baseDeckY = 0.31;
        const color = getComponentDisplayColor(comp, idx);
        const isSelected = selectedComponentId === comp.id;

        // Subtle volumetric proxy scaled by cube root of mass
        const sizeScale = Math.min(0.36, Math.max(0.14, 0.075 * Math.cbrt(Math.max(1, comp.mass))));
        const blockH = sizeScale * 0.72;
        const blockY = baseDeckY + blockH / 2;

        // Anti-overlap callout displacement (subtle fan-out near centerline + height tiers)
        const baseLabelY = baseDeckY + blockH;
        const nearCenter = Math.abs(posX) < 0.25;
        const labelX = nearCenter
          ? posX + (idx % 2 === 0 ? 0.36 : -0.36)
          : posX + Math.sign(posX) * 0.22;
        const labelY = baseLabelY + 0.28 + (idx % 3) * 0.16 + (isSelected ? 0.08 : 0);
        const labelZ = posZ + (idx % 2 === 0 ? -0.1 : 0.1);
        const labelLineMid: [number, number, number] = [
          (posX + labelX) / 2,
          (baseLabelY + labelY) / 2,
          (posZ + labelZ) / 2,
        ];
        const dxL = labelX - posX;
        const dyL = labelY - baseLabelY;
        const dzL = labelZ - posZ;
        const stemLen = Math.sqrt(dxL * dxL + dyL * dyL + dzL * dzL);
        const stemQuat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(dxL, dyL, dzL).normalize()
        );

        return (
          <group key={comp.id}>
            {/* Selectable Mass Proxy Volume */}
            <group
              position={[posX, blockY, posZ]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectComponent(comp.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <mesh>
                <boxGeometry args={[sizeScale, blockH, sizeScale]} />
                <meshStandardMaterial
                  color={isSelected ? '#00e3fd' : color}
                  emissive={isSelected ? '#00e3fd' : color}
                  emissiveIntensity={isSelected ? 0.55 : 0.25}
                  metalness={0.45}
                  roughness={0.28}
                  transparent
                  opacity={isSelected ? 0.92 : 0.78}
                />
              </mesh>

              {/* Wireframe Highlight Cage on Selection */}
              {isSelected && (
                <mesh>
                  <boxGeometry args={[sizeScale + 0.06, blockH + 0.06, sizeScale + 0.06]} />
                  <meshBasicMaterial color="#00e3fd" wireframe />
                </mesh>
              )}
            </group>

            {/* Plumb Line & Floor Target Ring */}
            <mesh position={[posX, blockY / 2, posZ]}>
              <cylinderGeometry args={[0.003, 0.003, blockY, 8]} />
              <meshBasicMaterial color={isSelected ? '#00e3fd' : color} transparent opacity={0.6} />
            </mesh>
            <mesh position={[posX, 0.016, posZ]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[isSelected ? 0.09 : 0.05, isSelected ? 0.12 : 0.07, 24]} />
              <meshBasicMaterial color={isSelected ? '#00e3fd' : color} side={THREE.DoubleSide} />
            </mesh>

            {/* Leader Stem from Component Block to Staggered Label */}
            {stemLen > 0.01 && (
              <mesh position={labelLineMid} quaternion={stemQuat}>
                <cylinderGeometry args={[0.0025, 0.0025, stemLen, 6]} />
                <meshBasicMaterial color={isSelected ? '#00e3fd' : color} transparent opacity={0.7} />
              </mesh>
            )}

            {/* Selected Component X & Y Coordinate Trace Guides to Datum Axes */}
            {isSelected && (
              <group>
                {/* Guide along Z (X_phys distance from Front Axle Z=0) */}
                {Math.abs(posZ) > 0.01 && (
                  <mesh position={[posX, 0.018, posZ / 2]}>
                    <boxGeometry args={[0.01, 0.004, Math.abs(posZ)]} />
                    <meshBasicMaterial color="#f97316" />
                  </mesh>
                )}
                {/* Guide along X (Y_phys distance from Centerline X=0) */}
                {Math.abs(posX) > 0.01 && (
                  <mesh position={[posX / 2, 0.018, posZ]}>
                    <boxGeometry args={[Math.abs(posX), 0.004, 0.01]} />
                    <meshBasicMaterial color="#34d399" />
                  </mesh>
                )}
              </group>
            )}

            {/* Compact Clickable CAD Label */}
            <Html
              position={[labelX, labelY, labelZ]}
              center
              zIndexRange={isSelected ? [60, 0] : [25, 0]}
              className="select-none"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectComponent(comp.id);
                }}
                className={`px-2 py-0.5 rounded font-mono text-[10px] whitespace-nowrap backdrop-blur-md border transition-all cursor-pointer flex items-center gap-1.5 shadow-lg ${
                  isSelected
                    ? 'bg-cyan-950/95 border-cyan-400 text-cyan-200 ring-2 ring-cyan-400/50 scale-105'
                    : 'bg-slate-950/88 border-slate-600/80 text-slate-100 hover:border-cyan-400/80'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="font-bold max-w-[100px] truncate">{comp.name || 'Unnamed'}</span>
                <span className="text-slate-400">({comp.mass}kg)</span>
              </button>
            </Html>
          </group>
        );
      })}
    </group>
  );
};

export const ChassisCADWorkspace3D: React.FC<ChassisCADWorkspace3DProps> = ({
  chassis,
  components,
  results,
  selectedComponentId,
  onSelectComponent,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    type: 'preset',
    preset: 'isometric',
    nonce: 0,
  });
  const [showDimensions, setShowDimensions] = useState(true);
  const [showComponents, setShowComponents] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const chassisValidation = useMemo(() => validateChassisParameters(chassis), [chassis]);
  const selectedComponent = useMemo(
    () => components.find((c) => c.id === selectedComponentId) || null,
    [components, selectedComponentId]
  );
  const selectedIndex = useMemo(
    () => components.findIndex((c) => c.id === selectedComponentId),
    [components, selectedComponentId]
  );

  const issueCameraCommand = (type: CameraCommand['type'], preset: CADCameraPreset) => {
    setCameraCommand((prev) => ({ type, preset, nonce: prev.nonce + 1 }));
  };

  // Safe chassis center for grid/contact shadows
  const L = (chassis.wheelbase > 0 ? chassis.wheelbase : 2650) / 1000;
  const ohF = (typeof chassis.ohF === 'number' && chassis.ohF >= 0 ? chassis.ohF : 850) / 1000;
  const ohR = (typeof chassis.ohR === 'number' && chassis.ohR >= 0 ? chassis.ohR : 700) / 1000;
  const zCenter = (-ohF + L + ohR) / 2;

  // Boundary check for selected component relative to chassis envelope
  const selectedBoundsCheck = useMemo(() => {
    if (!selectedComponent) return null;
    const minX = -(typeof chassis.ohF === 'number' && chassis.ohF >= 0 ? chassis.ohF : 0);
    const maxX = minX + (chassis.length || 0);
    const halfW = (chassis.width || 0) / 2;
    const insideX = selectedComponent.x >= minX && selectedComponent.x <= maxX;
    const insideY = Math.abs(selectedComponent.y) <= halfW;
    return {
      inside: insideX && insideY,
      minX,
      maxX,
      halfW,
    };
  }, [selectedComponent, chassis]);

  return (
    <div className="bg-surface-container-low rounded-xl border border-outline-variant/30 shadow-2xl overflow-hidden font-mono">
      {/* ======================================================== */}
      {/* 1. CAD WORKSPACE HEADER & VIEWPORT TOOLBAR               */}
      {/* ======================================================== */}
      <div className="bg-surface-container px-4 py-3 border-b border-outline-variant/30 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary-container shadow-[0_0_8px_#00e3fd]"></span>
            <div>
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                LIVE 3D CAD GEOMETRY WORKSPACE
                <span className="text-[10px] px-2 py-0.5 rounded bg-secondary-container/15 text-secondary-fixed border border-secondary-container/40">
                  REAL-TIME
                </span>
              </h3>
              <p className="text-[11px] font-sans text-on-surface-variant">
                Interactive parametric chassis frame, dimension callouts, and payload coordinate inspector.
              </p>
            </div>
          </div>

          {/* Mobile/Tablet Sidebar Toggle */}
          <button
            type="button"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
            className="xl:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/40 text-xs text-secondary-fixed hover:bg-surface-bright cursor-pointer"
            title={isSidebarOpen ? 'Collapse Engineering Sidebar' : 'Expand Engineering Sidebar'}
          >
            {isSidebarOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            <span className="hidden sm:inline">{isSidebarOpen ? 'Hide Panel' : 'Inspector'}</span>
          </button>
        </div>

        {/* Viewport Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Camera View Presets */}
          <div className="flex flex-wrap items-center gap-1 bg-surface-container-lowest p-1 rounded-lg border border-outline-variant/30">
            {(
              [
                { id: 'isometric', label: 'Isometric' },
                { id: 'top', label: 'Top' },
                { id: 'front', label: 'Front' },
                { id: 'side', label: 'Side' },
              ] as { id: CADCameraPreset; label: string }[]
            ).map((btn) => {
              const isActive =
                cameraCommand.type !== 'fit' &&
                (cameraCommand.type === 'reset' ? btn.id === 'isometric' : cameraCommand.preset === btn.id);
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => issueCameraCommand('preset', btn.id)}
                  className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-secondary-container text-on-secondary-container'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          {/* Fit to Screen & Reset Camera */}
          <button
            type="button"
            onClick={() => issueCameraCommand('fit', cameraCommand.preset)}
            title="Fit entire chassis geometry to viewport"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface border border-outline-variant/40 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-secondary-fixed" />
            <span>Fit</span>
          </button>

          <button
            type="button"
            onClick={() => issueCameraCommand('reset', 'isometric')}
            title="Reset camera to default isometric view"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface border border-outline-variant/40 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-secondary-fixed" />
            <span>Reset</span>
          </button>

          {/* Show/Hide Toggles */}
          <button
            type="button"
            onClick={() => setShowDimensions((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
              showDimensions
                ? 'bg-cyan-950/60 border-cyan-500/60 text-cyan-200'
                : 'bg-surface-container-high border-outline-variant/40 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Dimensions</span>
          </button>

          <button
            type="button"
            onClick={() => setShowComponents((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
              showComponents
                ? 'bg-cyan-950/60 border-cyan-500/60 text-cyan-200'
                : 'bg-surface-container-high border-outline-variant/40 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Components</span>
          </button>

          {/* Desktop Sidebar Toggle */}
          <button
            type="button"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
            title={isSidebarOpen ? 'Collapse Engineering Sidebar' : 'Expand Engineering Sidebar'}
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-secondary-fixed border border-outline-variant/40 transition-colors cursor-pointer"
          >
            {isSidebarOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            <span>{isSidebarOpen ? 'Collapse Panel' : 'Engineering Panel'}</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. MAIN CAD BODY: 3D VIEWPORT + COLLAPSIBLE SIDEBAR      */}
      {/* ======================================================== */}
      <div className="flex flex-col xl:flex-row">
        {/* Left/Main 3D Canvas Area */}
        <div
          className="flex-1 min-w-0 relative overflow-hidden h-[440px] sm:h-[500px] xl:h-[640px] bg-surface-container-lowest"
          onContextMenu={(e) => e.preventDefault()}
        >
          <Canvas
            camera={{
              position: [4.2, 2.7, zCenter + 3.8],
              fov: 42,
              near: 0.1,
              far: 120,
            }}
            gl={{
              antialias: true,
              alpha: false,
              powerPreference: 'high-performance',
            }}
            onPointerMissed={() => onSelectComponent(null)}
            style={{ background: '#071324' }}
          >
            {/* Studio Lighting */}
            <ambientLight intensity={0.95} color="#f8fafc" />
            <directionalLight position={[8, 14, 8]} intensity={1.65} />
            <directionalLight position={[-8, 10, -8]} intensity={1.0} color="#cbd5e1" />
            <directionalLight position={[0, 5, zCenter - 7]} intensity={0.85} color="#00e3fd" />
            <directionalLight position={[0, 5, zCenter + 7]} intensity={0.8} color="#e2e8f0" />
            <hemisphereLight args={['#38bdf8', '#0f172a', 0.8]} />

            {/* Camera Controls */}
            <CADCameraController
              chassis={chassis}
              cameraCommand={cameraCommand}
              controlsRef={controlsRef}
            />

            {/* CAD Grid Floor */}
            <Grid
              args={[48, 48]}
              sectionSize={1}
              sectionColor="#1e3a8a"
              cellColor="#0c192d"
              position={[0, -0.002, zCenter]}
              fadeDistance={42}
              infiniteGrid
            />

            {/* Soft Ground Contact Shadow */}
            <ContactShadows
              position={[0, 0.002, zCenter]}
              opacity={0.55}
              scale={10}
              blur={1.8}
              far={3.5}
            />

            {/* Coordinate Axes at Front Axle Datum Origin */}
            <CADCoordinateAxes />

            {/* Live Parametric Metallic EV Chassis Model */}
            <ProceduralEVChassis chassis={chassis} />

            {/* Cyan CAD Envelope & Axle Datum Overlays */}
            <CADEnvelopeOverlay chassis={chassis} />

            {/* Dimension Lines, Arrowheads & Readable Labels */}
            <DimensionLines3D
              chassis={chassis}
              showDimensions={showDimensions}
              variant="cad"
            />

            {/* Interactive Component Markers */}
            <CADComponents3D
              components={components}
              selectedComponentId={selectedComponentId}
              onSelectComponent={(id) => onSelectComponent(id === selectedComponentId ? null : id)}
              showComponents={showComponents}
            />

            {/* Live Center of Gravity Target Marker */}
            {components.length > 0 && results.totalMassKg > 0 && (
              <CGMarker3D cg={results.cg} showCG={true} showLabels={true} />
            )}
          </Canvas>

          {/* Bottom-Left Controls Hint Overlay */}
          <div className="absolute bottom-3 left-3 bg-surface-container-lowest/90 border border-outline-variant/40 backdrop-blur-md px-3 py-1.5 rounded-lg text-[10px] text-on-surface-variant pointer-events-none select-none flex flex-wrap items-center gap-3 shadow-xl">
            <span>
              <strong className="text-cyan-300">Left Drag:</strong> Orbit
            </span>
            <span>
              <strong className="text-cyan-300">Right Drag:</strong> Pan
            </span>
            <span>
              <strong className="text-cyan-300">Scroll:</strong> Zoom
            </span>
            <span>
              <strong className="text-cyan-300">Click Node:</strong> Inspect Component
            </span>
          </div>

          {/* Top-Left Coordinate Convention Pill */}
          <div className="absolute top-3 left-3 bg-surface-container-lowest/90 border border-outline-variant/40 backdrop-blur-md px-3 py-1.5 rounded-lg text-[10px] text-on-surface-variant pointer-events-none select-none shadow-lg">
            Datum: <span className="text-secondary-fixed font-semibold">Front Axle X=0</span> •{' '}
            <span className="text-emerald-300 font-semibold">+Y Left / -Y Right</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* 3. COLLAPSIBLE ENGINEERING SIDEBAR                       */}
        {/* ======================================================== */}
        {isSidebarOpen && (
          <aside className="w-full xl:w-[360px] bg-surface-container-low border-t xl:border-t-0 xl:border-l border-outline-variant/30 p-4 space-y-4 xl:h-[640px] overflow-y-auto shrink-0">
            {/* Validation Status */}
            <div className="bg-surface-container p-3.5 rounded-lg border border-outline-variant/30 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                <span className="font-bold text-on-surface">GEOMETRY VALIDATION</span>
                {!chassisValidation.isValid ? (
                  <span className="inline-flex items-center gap-1 text-error font-bold">
                    <XCircle className="w-3.5 h-3.5" /> INVALID
                  </span>
                ) : chassisValidation.warnings.length > 0 ? (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5" /> WARNING
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> VALID
                  </span>
                )}
              </div>

              {!chassisValidation.isValid && (
                <div className="text-[10px] font-sans text-error space-y-0.5">
                  {Object.values(chassisValidation.errors).map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              )}

              {chassisValidation.warnings.map((warn, i) => (
                <div key={i} className="text-[10px] font-sans text-amber-300">
                  • {warn}
                </div>
              ))}
            </div>

            {/* Live Chassis Dimensions Readout */}
            <div className="bg-surface-container p-3.5 rounded-lg border border-outline-variant/30 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-on-surface border-b border-outline-variant/20 pb-1.5">
                <span className="flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-secondary-fixed" /> CHASSIS DIMENSIONS
                </span>
                <span className="text-[10px] font-normal text-on-surface-variant">mm</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {[
                  { label: 'Length', val: chassis.length },
                  { label: 'Width', val: chassis.width },
                  { label: 'Wheelbase', val: chassis.wheelbase },
                  { label: 'Front Track', val: chassis.trackF },
                  { label: 'Rear Track', val: chassis.trackR },
                  { label: 'Front OH', val: chassis.ohF },
                  { label: 'Rear OH', val: chassis.ohR },
                ].map((d) => (
                  <div
                    key={d.label}
                    className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded border border-outline-variant/20"
                  >
                    <span className="text-on-surface-variant text-[10px]">{d.label}</span>
                    <span className="font-bold text-secondary-fixed">{d.val}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Selected Component Inspector */}
            <div className="bg-surface-container p-3.5 rounded-lg border border-outline-variant/30 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-on-surface border-b border-outline-variant/20 pb-1.5">
                <span className="flex items-center gap-1.5">
                  <MousePointerClick className="w-3.5 h-3.5 text-secondary-fixed" /> SELECTED COMPONENT
                </span>
                {selectedComponent && (
                  <button
                    type="button"
                    onClick={() => onSelectComponent(null)}
                    className="text-[10px] text-on-surface-variant hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {selectedComponent ? (
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-bold text-cyan-200 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: getComponentDisplayColor(
                            selectedComponent,
                            Math.max(0, selectedIndex)
                          ),
                        }}
                      />
                      <span className="truncate">{selectedComponent.name || 'Unnamed'}</span>
                    </div>
                    <span className="font-bold text-white shrink-0">
                      {selectedComponent.mass} kg
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-surface-container-high/60 p-2 rounded border border-outline-variant/20">
                      <div className="text-[10px] text-on-surface-variant">Longitudinal (X)</div>
                      <div className="font-bold text-orange-300">{selectedComponent.x} mm</div>
                    </div>
                    <div className="bg-surface-container-high/60 p-2 rounded border border-outline-variant/20">
                      <div className="text-[10px] text-on-surface-variant">Lateral (Y)</div>
                      <div className="font-bold text-emerald-300">
                        {selectedComponent.y >= 0 ? `+${selectedComponent.y}` : selectedComponent.y} mm
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between text-[10px] text-on-surface-variant pt-0.5">
                    <span>
                      Weight: <strong className="text-on-surface">{(selectedComponent.mass * 9.81).toFixed(1)} N</strong>
                    </span>
                    <span>
                      Share:{' '}
                      <strong className="text-secondary-fixed">
                        {results.totalMassKg > 0
                          ? ((selectedComponent.mass / results.totalMassKg) * 100).toFixed(1)
                          : '0.0'}
                        %
                      </strong>
                    </span>
                  </div>

                  {selectedBoundsCheck && !selectedBoundsCheck.inside && (
                    <div className="text-[10px] text-amber-300 bg-amber-950/40 border border-amber-500/40 rounded px-2 py-1">
                      ⚠ Outside chassis envelope ({selectedBoundsCheck.minX}..{selectedBoundsCheck.maxX} mm X, ±{selectedBoundsCheck.halfW} mm Y)
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] font-sans text-on-surface-variant py-1">
                  Click any component marker in the 3D scene or select one below to inspect coordinates.
                </div>
              )}
            </div>

            {/* Component Count & Interactive Selector List */}
            <div className="bg-surface-container p-3.5 rounded-lg border border-outline-variant/30 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-on-surface border-b border-outline-variant/20 pb-1.5">
                <span className="flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5 text-secondary-fixed" /> COMPONENTS ({components.length})
                </span>
                <span className="text-[10px] text-secondary-fixed">
                  {results.totalMassKg.toFixed(1)} kg
                </span>
              </div>

              {components.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {components.map((comp, idx) => {
                    const color = getComponentDisplayColor(comp, idx);
                    const isSelected = comp.id === selectedComponentId;
                    return (
                      <button
                        key={comp.id}
                        type="button"
                        onClick={() => onSelectComponent(isSelected ? null : comp.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border text-left text-[10px] transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/60 border-cyan-400 text-cyan-200'
                            : 'bg-surface-container-high/50 border-outline-variant/20 text-on-surface hover:border-cyan-400/50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span className="truncate font-semibold">{comp.name || 'Unnamed'}</span>
                        </span>
                        <span className="text-on-surface-variant shrink-0 ml-2">
                          {comp.mass}kg • ({comp.x}, {comp.y})
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] font-sans text-on-surface-variant py-1">
                  No components configured. Use &ldquo;+ ADD LOAD&rdquo; above.
                </div>
              )}
            </div>

            {/* Coordinate System & Live CG Coordinates */}
            <div className="bg-surface-container p-3.5 rounded-lg border border-outline-variant/30 space-y-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-on-surface border-b border-outline-variant/20 pb-1.5">
                <Compass className="w-3.5 h-3.5 text-secondary-fixed" /> COORDINATE SYSTEM
              </div>
              <div className="text-[10px] font-sans text-on-surface-variant space-y-0.5">
                <div>• Origin (0, 0): Front Axle Centerline</div>
                <div>• +X Longitudinal: Rearward (+L at Rear Axle)</div>
                <div>• +Y Lateral: Left (+Y) / Right (-Y)</div>
              </div>
              <div className="pt-1 border-t border-outline-variant/20 flex items-center justify-between">
                <span className="text-on-surface-variant flex items-center gap-1">
                  <Layers className="w-3 h-3 text-cyan-400" /> Calculated CG:
                </span>
                <span className="font-bold text-secondary-fixed">
                  {results.totalMassKg > 0
                    ? `(${Math.round(results.cg.x)}, ${results.cg.y >= 0 ? `+${Math.round(results.cg.y)}` : Math.round(results.cg.y)}) mm`
                    : 'N/A'}
                </span>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
