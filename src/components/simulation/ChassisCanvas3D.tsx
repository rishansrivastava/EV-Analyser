import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, ContactShadows } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { ChassisParameters, ComponentLoad, CalculationResults, DynamicLoadState } from '../../types/chassis';
import { estimateDynamicWheelLoads } from '../../physics/calculator';
import { ProceduralEVChassis } from './ProceduralEVChassis';
import { ComponentLoad3D } from './ComponentLoad3D';
import { CGMarker3D } from './CGMarker3D';
import { WheelReactions3D } from './WheelReactions3D';
import { DimensionLines3D } from './DimensionLines3D';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';

export type CameraPreset = 'isometric' | 'top' | 'side' | 'front';

interface ChassisCanvas3DProps {
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  showLoadArrows?: boolean;
  showLoadLabels?: boolean;
  showWheelArrows?: boolean;
  showWheelLabels?: boolean;
  showCG?: boolean;
  showCGLabel?: boolean;
  showDimensions?: boolean;
  showValues?: boolean;
  cameraPreset?: CameraPreset;
  resetKey?: number;
  onDynamicUpdate?: (state: DynamicLoadState) => void;
}

interface KeyState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
}

// Controller component to manage OrbitControls, Camera view, and Vehicle Dynamics
const CameraController: React.FC<{
  preset: CameraPreset;
  chassis: ChassisParameters;
  results: CalculationResults;
  resetKey?: number;
  vehicleGroupRef: React.RefObject<THREE.Group>;
  steerRef: React.MutableRefObject<number>;
  rollRef: React.MutableRefObject<number>;
  keysRef: React.MutableRefObject<KeyState>;
  onDynamicUpdate?: (state: DynamicLoadState) => void;
  onTelemetry?: (speedKmh: number, steerDeg: number) => void;
  onResetVehicleRef?: React.MutableRefObject<(() => void) | null>;
  controlsRef: React.RefObject<OrbitControlsImpl>;
}> = ({
  preset,
  chassis,
  results,
  resetKey = 0,
  vehicleGroupRef,
  steerRef,
  rollRef,
  keysRef,
  onDynamicUpdate,
  onTelemetry,
  onResetVehicleRef,
  controlsRef,
}) => {
  const { camera, size } = useThree();

  const L = (chassis.wheelbase || 2650) / 1000;
  const ohF = (chassis.ohF || 850) / 1000;
  const ohR = (chassis.ohR || 700) / 1000;
  const zFrontBumper = -ohF;
  const zRearBumper = L + ohR;
  const zCenter = (zFrontBumper + zRearBumper) / 2;

  // Aspect correction for narrower viewports
  const aspect = size.width / Math.max(1, size.height);
  const aspectCorrection = aspect < 1.45 ? Math.min(1.35, Math.max(1.0, 1.48 / aspect)) : 1.0;

  const xTarget = preset === 'isometric' ? -0.16 : 0;
  const yTarget = preset === 'top' ? 0 : preset === 'isometric' ? 0.22 : 0.35;
  const zTarget = preset === 'isometric' ? zCenter + 0.05 : zCenter;

  const targetVector: [number, number, number] = [xTarget, yTarget, zTarget];

  // Vehicle dynamic state
  const vehicleState = useRef({
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    steerAngle: 0,
    wheelRoll: 0,
  });

  const prevSpeedRef = useRef(0);
  const lastTelemetryTime = useRef(0);

  // Reset vehicle to origin without displacing camera
  const resetVehicleToOrigin = useCallback(() => {
    vehicleState.current = {
      x: 0,
      z: 0,
      heading: 0,
      speed: 0,
      steerAngle: 0,
      wheelRoll: 0,
    };
    prevSpeedRef.current = 0;
    steerRef.current = 0;
    rollRef.current = 0;
    if (vehicleGroupRef.current) {
      vehicleGroupRef.current.position.set(0, 0, 0);
      vehicleGroupRef.current.rotation.set(0, 0, 0);
    }
    if (onTelemetry) onTelemetry(0, 0);
    if (onDynamicUpdate) {
      const staticDynamic = estimateDynamicWheelLoads(chassis, results, 0, 0, 0);
      onDynamicUpdate(staticDynamic);
    }
  }, [steerRef, rollRef, vehicleGroupRef, onTelemetry, onDynamicUpdate, chassis, results]);

  useEffect(() => {
    if (onResetVehicleRef) {
      onResetVehicleRef.current = () => {
        resetVehicleToOrigin();
      };
    }
  }, [onResetVehicleRef, resetVehicleToOrigin]);

  // Handle camera preset changes or reset
  useEffect(() => {
    resetVehicleToOrigin();

    if (preset === 'isometric') {
      camera.position.set(
        4.1 * aspectCorrection,
        2.55 * aspectCorrection,
        zCenter + 3.7 * aspectCorrection
      );
    } else if (preset === 'top') {
      camera.position.set(0, 7.6 * aspectCorrection, zCenter + 0.001);
    } else if (preset === 'side') {
      camera.position.set(6.8 * aspectCorrection, 0.35, zCenter);
    } else if (preset === 'front') {
      camera.position.set(0, 0.35, zCenter - 6.5 * aspectCorrection);
    }

    if (controlsRef.current) {
      controlsRef.current.target.set(xTarget, yTarget, zTarget);
      controlsRef.current.update();
    } else {
      camera.lookAt(new THREE.Vector3(xTarget, yTarget, zTarget));
    }
  }, [preset, chassis, camera, aspectCorrection, xTarget, yTarget, zTarget, zCenter, resetKey, resetVehicleToOrigin, controlsRef]);

  // 60FPS Vehicle Motion & Physics Integration Loop
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const v = vehicleState.current;
    const keys = keysRef.current;

    // 1. Front Wheel Steering Dynamics
    const STEER_MAX = 0.52; // ~30 degrees max steer
    const STEER_SPEED = 2.6; // rad/s response rate
    const STEER_RETURN = 3.6; // rad/s centering rate

    if (keys.left && !keys.right) {
      v.steerAngle = Math.min(STEER_MAX, v.steerAngle + STEER_SPEED * dt);
    } else if (keys.right && !keys.left) {
      v.steerAngle = Math.max(-STEER_MAX, v.steerAngle - STEER_SPEED * dt);
    } else {
      if (v.steerAngle > 0) {
        v.steerAngle = Math.max(0, v.steerAngle - STEER_RETURN * dt);
      } else if (v.steerAngle < 0) {
        v.steerAngle = Math.min(0, v.steerAngle + STEER_RETURN * dt);
      }
    }
    steerRef.current = v.steerAngle;

    // 2. Drive Acceleration & Rolling Resistance / Braking
    const ACCEL = 4.8; // m/s^2 forward acceleration
    const DECEL = 6.4; // m/s^2 deceleration
    const MAX_FWD = 4.2; // m/s (~15.1 km/h)
    const MAX_REV = 2.4; // m/s (~8.6 km/h)

    const prevSpeed = v.speed;
    if (keys.forward && !keys.backward) {
      v.speed = Math.min(MAX_FWD, v.speed + ACCEL * dt);
    } else if (keys.backward && !keys.forward) {
      v.speed = Math.max(-MAX_REV, v.speed - ACCEL * dt);
    } else {
      if (v.speed > 0) {
        v.speed = Math.max(0, v.speed - DECEL * dt);
      } else if (v.speed < 0) {
        v.speed = Math.min(0, v.speed + DECEL * dt);
      }
    }

    const currentAccelX = dt > 0 ? (v.speed - prevSpeed) / dt : 0;
    prevSpeedRef.current = v.speed;

    // 3. Vehicle Kinematics Integration (Bicycle Turning Model)
    if (Math.abs(v.speed) > 0.001) {
      const dist = v.speed * dt;
      // Bicycle model: heading angular velocity = (speed / L) * tan(steerAngle)
      const angularVelocity = (v.speed / Math.max(1.0, L)) * Math.tan(v.steerAngle);
      v.heading += angularVelocity * dt;

      // Local forward direction: -X is Left, +X is Right, -Z is Forward
      const dx = -Math.sin(v.heading) * dist;
      const dz = -Math.cos(v.heading) * dist;

      v.x += dx;
      v.z += dz;

      // Rolling wheels (tire radius 0.35m)
      v.wheelRoll -= dist / 0.35;
      rollRef.current = v.wheelRoll;
    }

    // 4. Update Vehicle Group in Scene Graph (Vehicle moves; camera stays controlled only by mouse!)
    if (vehicleGroupRef.current) {
      vehicleGroupRef.current.position.set(v.x, 0, v.z);
      vehicleGroupRef.current.rotation.y = v.heading;
    }

    // 5. Throttled Telemetry & Dynamic Load Updates (approx 15-20 FPS)
    const now = performance.now();
    if (now - lastTelemetryTime.current > 66) {
      lastTelemetryTime.current = now;

      // Calculate dynamic weight transfer model
      const dynamic = estimateDynamicWheelLoads(
        chassis,
        results,
        v.speed,
        currentAccelX,
        v.steerAngle
      );

      if (onTelemetry) {
        onTelemetry(v.speed * 3.6, (v.steerAngle * 180) / Math.PI);
      }
      if (onDynamicUpdate) {
        onDynamicUpdate(dynamic);
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      target={targetVector}
      makeDefault
      enablePan={true}
      enableRotate={true}
      enableZoom={true}
      screenSpacePanning={true}
      keyEvents={false}
      keys={{
        LEFT: '',
        UP: '',
        RIGHT: '',
        BOTTOM: '',
      }}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
      enableDamping
      dampingFactor={0.06}
      maxPolarAngle={Math.PI / 2 - 0.01}
      minDistance={1.0}
      maxDistance={22.0}
    />
  );
};

export const ChassisCanvas3D: React.FC<ChassisCanvas3DProps> = ({
  chassis,
  components,
  results,
  showLoadArrows = true,
  showLoadLabels = false,
  showWheelArrows = true,
  showWheelLabels = false,
  showCG = true,
  showCGLabel = false,
  showDimensions = false,
  showValues = true,
  cameraPreset = 'isometric',
  resetKey = 0,
  onDynamicUpdate,
}) => {
  const L = (chassis.wheelbase || 2650) / 1000;
  const ohF = (chassis.ohF || 850) / 1000;
  const ohR = (chassis.ohR || 700) / 1000;
  const zFrontBumper = -ohF;
  const zRearBumper = L + ohR;
  const zCenter = (zFrontBumper + zRearBumper) / 2;

  // Scene references
  const vehicleGroupRef = useRef<THREE.Group>(null);
  const steerRef = useRef<number>(0);
  const rollRef = useRef<number>(0);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const onResetVehicleRef = useRef<(() => void) | null>(null);

  // Active keyboard state
  const keysRef = useRef<KeyState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
  });

  // UI display state for active keys and telemetry readout
  const [keyDisplay, setKeyDisplay] = useState<KeyState>({
    forward: false,
    backward: false,
    left: false,
    right: false,
  });

  const [telemetry, setTelemetry] = useState({ speedKmh: 0, steerDeg: 0 });
  const [localDynamic, setLocalDynamic] = useState<DynamicLoadState | null>(null);

  const handleTelemetry = useCallback((speedKmh: number, steerDeg: number) => {
    setTelemetry({ speedKmh, steerDeg });
  }, []);

  const handleDynamicState = useCallback(
    (dynamic: DynamicLoadState) => {
      setLocalDynamic(dynamic);
      if (onDynamicUpdate) {
        onDynamicUpdate(dynamic);
      }
    },
    [onDynamicUpdate]
  );

  // Keyboard Event Listeners with strict preventDefault on Arrow keys
  useEffect(() => {
    const isEditingInput = () => {
      const activeEl = document.activeElement;
      return (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Prevent browser from scrolling with arrow keys while simulation is active
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) ||
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        if (!isEditingInput()) {
          e.preventDefault();
          e.stopPropagation();
        }
      }

      if (isEditingInput()) return;

      if (e.code === 'ArrowUp' || e.key === 'ArrowUp' || e.code === 'KeyW') {
        keysRef.current.forward = true;
        setKeyDisplay((prev) => (prev.forward ? prev : { ...prev, forward: true }));
      }
      if (e.code === 'ArrowDown' || e.key === 'ArrowDown' || e.code === 'KeyS') {
        keysRef.current.backward = true;
        setKeyDisplay((prev) => (prev.backward ? prev : { ...prev, backward: true }));
      }
      if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft' || e.code === 'KeyA') {
        keysRef.current.left = true;
        setKeyDisplay((prev) => (prev.left ? prev : { ...prev, left: true }));
      }
      if (e.code === 'ArrowRight' || e.key === 'ArrowRight' || e.code === 'KeyD') {
        keysRef.current.right = true;
        setKeyDisplay((prev) => (prev.right ? prev : { ...prev, right: true }));
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) ||
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        if (!isEditingInput()) {
          e.preventDefault();
          e.stopPropagation();
        }
      }

      if (e.code === 'ArrowUp' || e.key === 'ArrowUp' || e.code === 'KeyW') {
        keysRef.current.forward = false;
        setKeyDisplay((prev) => (!prev.forward ? prev : { ...prev, forward: false }));
      }
      if (e.code === 'ArrowDown' || e.key === 'ArrowDown' || e.code === 'KeyS') {
        keysRef.current.backward = false;
        setKeyDisplay((prev) => (!prev.backward ? prev : { ...prev, backward: false }));
      }
      if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft' || e.code === 'KeyA') {
        keysRef.current.left = false;
        setKeyDisplay((prev) => (!prev.left ? prev : { ...prev, left: false }));
      }
      if (e.code === 'ArrowRight' || e.key === 'ArrowRight' || e.code === 'KeyD') {
        keysRef.current.right = false;
        setKeyDisplay((prev) => (!prev.right ? prev : { ...prev, right: false }));
      }
    };

    const handleBlur = () => {
      keysRef.current = { forward: false, backward: false, left: false, right: false };
      setKeyDisplay({ forward: false, backward: false, left: false, right: false });
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp, { passive: false });
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const handleButtonDown = (key: keyof KeyState) => {
    keysRef.current[key] = true;
    setKeyDisplay((prev) => ({ ...prev, [key]: true }));
  };

  const handleButtonUp = (key: keyof KeyState) => {
    keysRef.current[key] = false;
    setKeyDisplay((prev) => ({ ...prev, [key]: false }));
  };

  // 3D wheel reaction arrows scale in real time with dynamic load transfer
  const activeWheelLoads = localDynamic ? localDynamic.wheelLoads : results.wheelLoads;

  return (
    <div
      tabIndex={0}
      className="w-full h-full relative bg-surface-container-lowest rounded-xl overflow-hidden border border-outline-variant/30 shadow-2xl focus:outline-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <Canvas
        camera={{
          position: [4.1, 2.55, zCenter + 3.7],
          fov: 42,
          near: 0.1,
          far: 100,
        }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        }}
        style={{ background: '#081425' }}
      >
        {/* ======================================================== */}
        {/* 1. PROFESSIONAL AUTOMOTIVE CAE STUDIO LIGHTING           */}
        {/* ======================================================== */}
        <ambientLight intensity={0.9} color="#f8fafc" />
        <directionalLight position={[8, 14, 8]} intensity={1.7} castShadow />
        <directionalLight position={[-8, 10, -8]} intensity={1.0} color="#cbd5e1" />
        <directionalLight position={[0, 4, zCenter - 6]} intensity={0.9} color="#e2e8f0" />
        <directionalLight position={[0, 4, zCenter + 6]} intensity={0.9} color="#e2e8f0" />
        <directionalLight position={[0, -2, zCenter]} intensity={0.7} color="#94a3b8" />
        <directionalLight position={[0, 5, zCenter - 7]} intensity={0.75} color="#00e3fd" />
        <hemisphereLight args={['#38bdf8', '#0f172a', 0.85]} />

        {/* ======================================================== */}
        {/* 2. CAMERA & VEHICLE DYNAMICS CONTROLLER                  */}
        {/* ======================================================== */}
        <CameraController
          preset={cameraPreset}
          chassis={chassis}
          results={results}
          resetKey={resetKey}
          vehicleGroupRef={vehicleGroupRef}
          steerRef={steerRef}
          rollRef={rollRef}
          keysRef={keysRef}
          onDynamicUpdate={handleDynamicState}
          onTelemetry={handleTelemetry}
          onResetVehicleRef={onResetVehicleRef}
          controlsRef={controlsRef}
        />

        {/* ======================================================== */}
        {/* 3. STUDIO GROUND GRID & DATUM ORIGIN (Fixed in World)    */}
        {/* ======================================================== */}
        <Grid
          args={[40, 40]}
          sectionSize={1}
          sectionColor="#1e3a8a"
          cellColor="#0d1829"
          position={[0, -0.002, zCenter]}
          fadeDistance={35}
          infiniteGrid
        />

        {/* Datum Origin Axis Crosshairs (World 0, 0, 0) */}
        <group position={[0, 0.005, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.08, 0.095, 32]} />
            <meshBasicMaterial color="#00e3fd" />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.24, 0.002, 0.004]} />
            <meshBasicMaterial color="#00e3fd" />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.004, 0.002, 0.24]} />
            <meshBasicMaterial color="#00e3fd" />
          </mesh>
        </group>

        {/* ======================================================== */}
        {/* 4. MOVING VEHICLE ASSEMBLY (Vehicle drives across grid)  */}
        {/* ======================================================== */}
        <group ref={vehicleGroupRef}>
          {/* Ground Contact Shadows underneath Chassis */}
          <ContactShadows
            position={[0, 0.002, zCenter]}
            opacity={0.65}
            scale={8}
            blur={1.8}
            far={3.5}
          />

          {/* Procedural EV Skateboard Chassis with Steer & Roll */}
          <ProceduralEVChassis
            chassis={chassis}
            showDimensions={showDimensions}
            steerRef={steerRef}
            rollRef={rollRef}
          />

          {/* 3D Component Load Vectors & Anti-Overlap Labels */}
          <ComponentLoad3D
            components={components}
            showArrows={showLoadArrows}
            showLabels={showLoadLabels}
            showValues={showValues}
          />

          {/* 3D Center of Gravity Target & Ground Plumb-Line */}
          <CGMarker3D
            cg={results.cg}
            showCG={showCG}
            showLabels={showCGLabel}
          />

          {/* 3D Upward Wheel Reactions & Outward Cards (Dynamic Loads) */}
          <WheelReactions3D
            wheelLoads={activeWheelLoads}
            chassis={chassis}
            showReactions={showWheelArrows}
            showLabels={showWheelLabels}
            showValues={showValues}
          />

          {/* 3D Dimension Extension Lines & Span Badges */}
          <DimensionLines3D chassis={chassis} showDimensions={showDimensions} />
        </group>
      </Canvas>

      {/* Viewport Floating Info Pill */}
      <div className="absolute bottom-3 left-4 text-[11px] font-mono text-on-surface-variant bg-surface-container-lowest/90 px-3.5 py-2 rounded-lg backdrop-blur-md border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 select-none shadow-xl pointer-events-none">
        <span className="flex items-center gap-1.5 font-semibold text-white">
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse"></span>
          E-MOTION 3D Simulation
        </span>
        <span className="text-secondary-fixed/90">
          <span className="text-cyan-300 font-semibold">Arrow Keys:</span> Move &amp; Steer Vehicle | <span className="text-cyan-300 font-semibold">Mouse:</span> Rotate, Pan &amp; Zoom View
        </span>
      </div>

      {/* 3D Drive & Steer Telemetry HUD */}
      <div className="absolute bottom-3 right-4 select-none font-mono text-xs flex flex-col items-end gap-2 pointer-events-auto">
        <div className="bg-surface-container-lowest/90 px-3.5 py-2.5 rounded-xl backdrop-blur-md border border-outline-variant/40 shadow-2xl flex flex-col gap-2">
          {/* Telemetry Gauge Readout */}
          <div className="flex items-center justify-between gap-4 text-[11px] pb-1.5 border-b border-outline-variant/30">
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
              <span>SPEED:</span>
              <span className="text-white font-bold">{Math.abs(telemetry.speedKmh).toFixed(1)} km/h</span>
              <span className="text-[10px] text-cyan-400 font-semibold">
                {telemetry.speedKmh > 0.1 ? 'FWD' : telemetry.speedKmh < -0.1 ? 'REV' : 'IDLE'}
              </span>
            </div>
            <div className="flex items-center gap-1 text-on-surface-variant">
              <span>STEER:</span>
              <span
                className={`font-bold ${
                  telemetry.steerDeg > 1 ? 'text-amber-400' : telemetry.steerDeg < -1 ? 'text-cyan-400' : 'text-white'
                }`}
              >
                {Math.abs(telemetry.steerDeg).toFixed(0)}° {telemetry.steerDeg > 1 ? '◀ L' : telemetry.steerDeg < -1 ? 'R ▶' : 'CTR'}
              </span>
            </div>
          </div>

          {/* Arrow Keys D-Pad */}
          <div className="flex items-center justify-between gap-3 pt-0.5">
            <div className="text-[10px] text-on-surface-variant/80 hidden sm:block">
              <div><span className="text-cyan-300 font-semibold">▲ / ▼</span> Move</div>
              <div><span className="text-cyan-300 font-semibold">◀ / ▶</span> Steer</div>
            </div>

            <div className="flex flex-col items-center gap-1">
              {/* Up Arrow */}
              <button
                type="button"
                onMouseDown={() => handleButtonDown('forward')}
                onMouseUp={() => handleButtonUp('forward')}
                onMouseLeave={() => handleButtonUp('forward')}
                onTouchStart={(e) => {
                  e.preventDefault();
                  handleButtonDown('forward');
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  handleButtonUp('forward');
                }}
                title="Up Arrow: Drive Forward"
                className={`w-8 h-8 rounded-lg flex items-center justify-center border font-bold transition-all cursor-pointer ${
                  keyDisplay.forward
                    ? 'bg-cyan-500/40 text-cyan-200 border-cyan-400 shadow-[0_0_12px_#22d3ee] scale-95'
                    : 'bg-surface-container/80 text-on-surface-variant border-outline-variant/50 hover:bg-surface-container hover:text-white'
                }`}
              >
                <ArrowUp className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1">
                {/* Left Arrow */}
                <button
                  type="button"
                  onMouseDown={() => handleButtonDown('left')}
                  onMouseUp={() => handleButtonUp('left')}
                  onMouseLeave={() => handleButtonUp('left')}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    handleButtonDown('left');
                  }}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    handleButtonUp('left');
                  }}
                  title="Left Arrow: Steer Left"
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border font-bold transition-all cursor-pointer ${
                    keyDisplay.left
                      ? 'bg-cyan-500/40 text-cyan-200 border-cyan-400 shadow-[0_0_12px_#22d3ee] scale-95'
                      : 'bg-surface-container/80 text-on-surface-variant border-outline-variant/50 hover:bg-surface-container hover:text-white'
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                {/* Down Arrow */}
                <button
                  type="button"
                  onMouseDown={() => handleButtonDown('backward')}
                  onMouseUp={() => handleButtonUp('backward')}
                  onMouseLeave={() => handleButtonUp('backward')}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    handleButtonDown('backward');
                  }}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    handleButtonUp('backward');
                  }}
                  title="Down Arrow: Drive Backward"
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border font-bold transition-all cursor-pointer ${
                    keyDisplay.backward
                      ? 'bg-cyan-500/40 text-cyan-200 border-cyan-400 shadow-[0_0_12px_#22d3ee] scale-95'
                      : 'bg-surface-container/80 text-on-surface-variant border-outline-variant/50 hover:bg-surface-container hover:text-white'
                  }`}
                >
                  <ArrowDown className="w-4 h-4" />
                </button>

                {/* Right Arrow */}
                <button
                  type="button"
                  onMouseDown={() => handleButtonDown('right')}
                  onMouseUp={() => handleButtonUp('right')}
                  onMouseLeave={() => handleButtonUp('right')}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    handleButtonDown('right');
                  }}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    handleButtonUp('right');
                  }}
                  title="Right Arrow: Steer Right"
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border font-bold transition-all cursor-pointer ${
                    keyDisplay.right
                      ? 'bg-cyan-500/40 text-cyan-200 border-cyan-400 shadow-[0_0_12px_#22d3ee] scale-95'
                      : 'bg-surface-container/80 text-on-surface-variant border-outline-variant/50 hover:bg-surface-container hover:text-white'
                  }`}
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Park / Reset Vehicle to Origin */}
            <button
              type="button"
              onClick={() => onResetVehicleRef.current?.()}
              title="Park / Return vehicle to datum origin"
              className="ml-1 p-2 rounded-lg bg-surface-container/80 text-on-surface-variant hover:text-cyan-300 hover:bg-surface-container border border-outline-variant/50 transition-all cursor-pointer flex flex-col items-center gap-0.5 text-[10px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="font-semibold text-[9px]">PARK</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
