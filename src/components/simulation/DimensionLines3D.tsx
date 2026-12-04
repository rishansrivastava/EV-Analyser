import React from 'react';
import { ChassisParameters } from '../../types/chassis';
import { Html } from '@react-three/drei';

interface DimensionLines3DProps {
  chassis: ChassisParameters;
  showDimensions?: boolean;
  variant?: 'simulation' | 'cad';
}

interface DimensionBarProps {
  axis: 'x' | 'z';
  start: number;
  end: number;
  fixedCoord1: number; // for axis='z', this is X; for axis='x', this is Z
  y?: number;
  extStartFrom?: number; // witness line start on perpendicular axis
  extEndFrom?: number;   // witness line start on perpendicular axis (defaults to extStartFrom)
  label: string;
  color?: string;
  badgeBorder?: string;
  badgeText?: string;
  labelOffset?: [number, number, number];
  distanceFactor?: number;
}

const DimensionAnnotation: React.FC<DimensionBarProps> = ({
  axis,
  start,
  end,
  fixedCoord1,
  y = 0.035,
  extStartFrom,
  extEndFrom,
  label,
  color = '#00e3fd',
  badgeBorder = 'border-cyan-400/80',
  badgeText = 'text-cyan-200',
  labelOffset = [0, 0.04, 0],
  distanceFactor,
}) => {
  const minVal = Math.min(start, end);
  const maxVal = Math.max(start, end);
  const span = maxVal - minVal;
  const mid = (minVal + maxVal) / 2;
  const coneLen = Math.min(0.085, Math.max(0.03, span * 0.22));
  const coneRadius = 0.022;
  const effectiveBarLen = Math.max(0.001, span - coneLen * 1.4);

  const renderWitness = (posAlongAxis: number, originPerp?: number) => {
    if (originPerp === undefined) {
      return (
        <mesh
          position={axis === 'z' ? [fixedCoord1, y, posAlongAxis] : [posAlongAxis, y, fixedCoord1]}
        >
          <boxGeometry args={axis === 'z' ? [0.14, 0.006, 0.01] : [0.01, 0.006, 0.14]} />
          <meshBasicMaterial color={color} transparent opacity={0.85} />
        </mesh>
      );
    }
    const extMid = (fixedCoord1 + originPerp) / 2;
    const extLen = Math.abs(fixedCoord1 - originPerp) + 0.08;
    const dir = Math.sign(fixedCoord1 - originPerp) || 1;
    const extCenter = originPerp + dir * (extLen / 2);

    return (
      <mesh
        position={
          axis === 'z'
            ? [Math.abs(fixedCoord1 - originPerp) > 0.01 ? extCenter : extMid, y, posAlongAxis]
            : [posAlongAxis, y, Math.abs(fixedCoord1 - originPerp) > 0.01 ? extCenter : extMid]
        }
      >
        <boxGeometry
          args={
            axis === 'z'
              ? [Math.max(0.1, extLen), 0.004, 0.006]
              : [0.006, 0.004, Math.max(0.1, extLen)]
          }
        />
        <meshBasicMaterial color={color} transparent opacity={0.45} />
      </mesh>
    );
  };

  const labelPos: [number, number, number] =
    axis === 'z'
      ? [fixedCoord1 + labelOffset[0], y + labelOffset[1], mid + labelOffset[2]]
      : [mid + labelOffset[0], y + labelOffset[1], fixedCoord1 + labelOffset[2]];

  return (
    <group>
      {/* Witness / Extension Lines */}
      {renderWitness(minVal, extStartFrom)}
      {span > 0.005 && renderWitness(maxVal, extEndFrom ?? extStartFrom)}

      {/* Main Dimension Line + Dual Cone Arrowheads */}
      {span > 0.01 && (
        <>
          <mesh position={axis === 'z' ? [fixedCoord1, y, mid] : [mid, y, fixedCoord1]}>
            <boxGeometry
              args={
                axis === 'z' ? [0.008, 0.008, effectiveBarLen] : [effectiveBarLen, 0.008, 0.008]
              }
            />
            <meshBasicMaterial color={color} />
          </mesh>

          {/* Min-end Arrowhead pointing outward toward minVal */}
          <mesh
            position={
              axis === 'z'
                ? [fixedCoord1, y, minVal + coneLen / 2]
                : [minVal + coneLen / 2, y, fixedCoord1]
            }
            rotation={axis === 'z' ? [-Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2]}
          >
            <coneGeometry args={[coneRadius, coneLen, 12]} />
            <meshBasicMaterial color={color} />
          </mesh>

          {/* Max-end Arrowhead pointing outward toward maxVal */}
          <mesh
            position={
              axis === 'z'
                ? [fixedCoord1, y, maxVal - coneLen / 2]
                : [maxVal - coneLen / 2, y, fixedCoord1]
            }
            rotation={axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, -Math.PI / 2]}
          >
            <coneGeometry args={[coneRadius, coneLen, 12]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </>
      )}

      {/* Dimension Text Callout */}
      <Html
        position={labelPos}
        center
        {...(distanceFactor ? { distanceFactor } : {})}
        zIndexRange={[30, 0]}
        className="select-none pointer-events-none"
      >
        <div
          className={`bg-slate-950/92 border ${badgeBorder} ${badgeText} px-2 py-0.5 rounded shadow-xl font-mono text-[10px] font-semibold whitespace-nowrap backdrop-blur-md`}
        >
          {label}
        </div>
      </Html>
    </group>
  );
};

export const DimensionLines3D: React.FC<DimensionLines3DProps> = ({
  chassis,
  showDimensions = true,
  variant = 'simulation',
}) => {
  if (!showDimensions) return null;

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

  // CAD variant: all 7 engineering dimensions with extension lines & arrowheads
  if (variant === 'cad') {
    const maxHalfW = Math.max(totalWidth / 2, Wf / 2, Wr / 2);
    const leftLenX = maxHalfW + 0.55;
    const rightChainX = -(maxHalfW + 0.55);
    const frontTrackZ = Math.min(zFrontBumper, 0) - 0.36;
    const overallWidthZ = Math.min(zFrontBumper, 0) - 0.78;
    const rearTrackZ = Math.max(zRearBumper, L) + 0.36;
    const lenStartZ = zCenter - totalLength / 2;
    const lenEndZ = zCenter + totalLength / 2;

    return (
      <group>
        {/* 1. Overall Chassis Length (Left side +X) */}
        <DimensionAnnotation
          axis="z"
          start={lenStartZ}
          end={lenEndZ}
          fixedCoord1={leftLenX}
          extStartFrom={totalWidth / 2}
          label={`Length: ${Math.round(chassis.length || 0).toLocaleString()} mm`}
          color="#00e3fd"
          badgeBorder="border-cyan-400/90"
          badgeText="text-cyan-200"
          labelOffset={[0.16, 0.05, 0]}
        />

        {/* 2. Front Overhang (Right side -X, front span) */}
        <DimensionAnnotation
          axis="z"
          start={zFrontBumper}
          end={0}
          fixedCoord1={rightChainX}
          extStartFrom={-(totalWidth / 2)}
          extEndFrom={-(Wf / 2)}
          label={`Front OH: ${Math.round(chassis.ohF ?? 0).toLocaleString()} mm`}
          color="#38bdf8"
          badgeBorder="border-sky-400/80"
          badgeText="text-sky-200"
          labelOffset={[-0.16, 0.05, 0]}
        />

        {/* 3. Wheelbase (Right side -X, axle-to-axle span) */}
        <DimensionAnnotation
          axis="z"
          start={0}
          end={L}
          fixedCoord1={rightChainX}
          extStartFrom={-(Wf / 2)}
          extEndFrom={-(Wr / 2)}
          label={`Wheelbase: ${Math.round(chassis.wheelbase || 0).toLocaleString()} mm`}
          color="#00e3fd"
          badgeBorder="border-cyan-400/90"
          badgeText="text-cyan-200"
          labelOffset={[-0.16, 0.05, 0]}
        />

        {/* 4. Rear Overhang (Right side -X, rear span) */}
        <DimensionAnnotation
          axis="z"
          start={L}
          end={zRearBumper}
          fixedCoord1={rightChainX}
          extStartFrom={-(Wr / 2)}
          extEndFrom={-(totalWidth / 2)}
          label={`Rear OH: ${Math.round(chassis.ohR ?? 0).toLocaleString()} mm`}
          color="#38bdf8"
          badgeBorder="border-sky-400/80"
          badgeText="text-sky-200"
          labelOffset={[-0.16, 0.05, 0]}
        />

        {/* 5. Front Track Width (Front inner span) */}
        <DimensionAnnotation
          axis="x"
          start={-Wf / 2}
          end={Wf / 2}
          fixedCoord1={frontTrackZ}
          extStartFrom={0}
          label={`Front Track: ${Math.round(chassis.trackF || 0).toLocaleString()} mm`}
          color="#38bdf8"
          badgeBorder="border-sky-400/80"
          badgeText="text-sky-200"
          labelOffset={[0, 0.05, -0.06]}
        />

        {/* 6. Overall Chassis Width (Front outer span) */}
        <DimensionAnnotation
          axis="x"
          start={-totalWidth / 2}
          end={totalWidth / 2}
          fixedCoord1={overallWidthZ}
          extStartFrom={zFrontBumper}
          label={`Width: ${Math.round(chassis.width || 0).toLocaleString()} mm`}
          color="#00e3fd"
          badgeBorder="border-cyan-400/90"
          badgeText="text-cyan-200"
          labelOffset={[0, 0.22, -0.06]}
        />

        {/* 7. Rear Track Width (Rear outer span) */}
        <DimensionAnnotation
          axis="x"
          start={-Wr / 2}
          end={Wr / 2}
          fixedCoord1={rearTrackZ}
          extStartFrom={L}
          label={`Rear Track: ${Math.round(chassis.trackR || 0).toLocaleString()} mm`}
          color="#38bdf8"
          badgeBorder="border-sky-400/80"
          badgeText="text-sky-200"
          labelOffset={[0, 0.05, 0.06]}
        />
      </group>
    );
  }

  // Simulation variant (existing behavior preserved)
  const wbSideX = Wf / 2 + 0.28;
  const lenSideX = -(Wf / 2 + 0.28);

  return (
    <group>
      <DimensionAnnotation
        axis="z"
        start={0}
        end={L}
        fixedCoord1={wbSideX}
        y={0.04}
        label={`Wheelbase: ${(chassis.wheelbase || 2650).toLocaleString()} mm`}
        color="#38bdf8"
        badgeBorder="border-sky-400/80"
        badgeText="text-sky-300"
        labelOffset={[0.12, 0.04, 0]}
        distanceFactor={4.5}
      />

      <DimensionAnnotation
        axis="z"
        start={zFrontBumper}
        end={zRearBumper}
        fixedCoord1={lenSideX}
        y={0.04}
        label={`Length: ${(chassis.length || 4200).toLocaleString()} mm`}
        color="#64748b"
        badgeBorder="border-slate-500/80"
        badgeText="text-slate-300"
        labelOffset={[-0.12, 0.04, 0]}
        distanceFactor={4.5}
      />

      <DimensionAnnotation
        axis="x"
        start={-Wf / 2}
        end={Wf / 2}
        fixedCoord1={-0.12}
        y={0.04}
        label={`Track (F): ${(chassis.trackF || 1580).toLocaleString()} mm`}
        color="#00e3fd"
        badgeBorder="border-cyan-500/60"
        badgeText="text-cyan-300"
        labelOffset={[0, 0.03, -0.08]}
        distanceFactor={4.5}
      />

      <DimensionAnnotation
        axis="x"
        start={-Wr / 2}
        end={Wr / 2}
        fixedCoord1={L + 0.12}
        y={0.04}
        label={`Track (R): ${(chassis.trackR || 1580).toLocaleString()} mm`}
        color="#00e3fd"
        badgeBorder="border-cyan-500/60"
        badgeText="text-cyan-300"
        labelOffset={[0, 0.03, 0.08]}
        distanceFactor={4.5}
      />
    </group>
  );
};
