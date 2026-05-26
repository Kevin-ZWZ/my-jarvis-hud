import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, extend } from '@react-three/fiber';
import { Points, PointMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { HologramShaderMaterial } from './HologramShader';

extend({ HologramShaderMaterial });

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

export type Engine = 'MACRO' | 'MICRO';

export interface HologramState {
  engine: Engine;
  transitionProgress: number;
  globeTransform: {
    scale: number;
    rotationX: number;
    rotationY: number;
  };
  mapTarget: {
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  };
  glitchFactor: number;
  zoom: number;
  /** Hand calibration status for HUD display */
  calibrated: boolean;
  calibrating: boolean;
}

interface HologramEarthProps {
  gestureStateRef?: React.MutableRefObject<{
    handPresent: boolean;
    isPinching: boolean;
    rawDistance: number;
    smoothedDistance: number;
    zoomDelta: number;
    rotationDeltaX: number;
    rotationDeltaY: number;
    cursorX: number;
    cursorY: number;
    landmarks: Float32Array | null;
  } | null>;
  hologramStateRef?: React.MutableRefObject<HologramState | null>;
  /** 外部触发重置缩放（切回地球模式） */
  resetZoomRef?: React.MutableRefObject<boolean>;
  children?: React.ReactNode;
}

// ────────────────────────────────────────────────────
// Continent ellipses → 1° raster grid (360×180)
// ────────────────────────────────────────────────────

type Ellipse = [number, number, number, number, number];

const CONTINENT_ELLIPSES: Ellipse[] = [
  [ -98,  48, 38, 28,  0], [ -80,  62, 18, 12,  0],
  [ -42,  72, 10, 12,  0], [ -85,  16,  6, 10,  0],
  [ -60, -15, 14, 30,  0], [ -55,   0,  8,  6,  0],
  [  15,  52, 22, 14,  0], [   0,  58, 10,  6, 20],
  [  22,   2, 22, 35,  0], [  35, -18,  5,  5,  0],
  [  47, -19,  2,  6, 15], [  80,  52, 60, 20,  0],
  [  78,  20, 10, 14,  0], [ 110,  -2, 18, 10,  0],
  [ 118,  -5, 10,  5,  0], [ 138,  36,  3, 12, 15],
  [  50,  30, 14, 10,  0], [ 135, -25, 15, 14,  0],
  [ 145, -35,  8,  4,  0], [ 174, -41,  2,  8, 20],
  [   0, -85, 90, 10,  0], [ -90, -85, 30, 10,  0],
  [  90, -85, 30, 10,  0], [  -4,  54,  3,  4, 10],
  [ 115,   0,  6,  5,  0], [ 105,  -5,  4,  2,  0],
  [ 128,  -3,  2,  2,  0], [ -72,  20,  8,  4, 10],
  [ 123,  12,  3,  6,  5], [  81,   7,  2,  2,  0],
  [ 146, -42,  2,  2,  0], [ -19,  65,  3,  2,  0],
];

const GRID_COLS = 360;
const GRID_ROWS = 180;

function rasterizeLandmask(): Uint8Array {
  const grid = new Uint8Array(GRID_ROWS * GRID_COLS);
  for (let row = 0; row < GRID_ROWS; row++) {
    const lat = 90 - row - 0.5;
    for (let col = 0; col < GRID_COLS; col++) {
      const lon = col - 180 + 0.5;
      let inside = false;
      for (const [cx, cy, rx, ry, rot] of CONTINENT_ELLIPSES) {
        const rad = (rot * Math.PI) / 180;
        const dx = lon - cx;
        const dy = lat - cy;
        if ((dx * Math.cos(rad) + dy * Math.sin(rad)) ** 2 / (rx * rx) +
            (-dx * Math.sin(rad) + dy * Math.cos(rad)) ** 2 / (ry * ry) < 1) {
          inside = true;
          break;
        }
      }
      if (inside) grid[row * GRID_COLS + col] = 1;
    }
  }
  return grid;
}

let _cachedGrid: Uint8Array | null = null;
function getLandGrid(): Uint8Array {
  if (!_cachedGrid) _cachedGrid = rasterizeLandmask();
  return _cachedGrid;
}

function isLand(phi: number, theta: number): boolean {
  const lat = 90 - (phi * 180) / Math.PI;
  let lon = ((theta * 180) / Math.PI) % 360;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  const row = Math.floor(90 - lat);
  const col = Math.floor(lon + 180);
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return false;
  return getLandGrid()[row * GRID_COLS + col] === 1;
}

function isCoast(phi: number, theta: number): boolean {
  if (!isLand(phi, theta)) return false;
  const lat = 90 - (phi * 180) / Math.PI;
  let lon = ((theta * 180) / Math.PI) % 360;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  const row = Math.floor(90 - lat);
  const col = Math.floor(lon + 180);
  const grid = getLandGrid();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= GRID_ROWS || c < 0 || c >= GRID_COLS) return true;
      if (grid[r * GRID_COLS + c] === 0) return true;
    }
  }
  return false;
}

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
const SPHERE_RADIUS = 1.4;
const TARGET_COUNT = 7500;
const MAX_SAMPLES = 60000;
const COLOR_CYAN = new THREE.Color('#00f3ff');
const COLOR_PURPLE = new THREE.Color('#9d00ff');

// ────────────────────────────────────────────────────
// Physics constants
// ────────────────────────────────────────────────────

const ROTATION_SENSITIVITY = 0.005;
const INERTIA_DECAY = 0.95;
const ZOOM_SENSITIVITY = 20;
const ZOOM_MIN = 0;
const ZOOM_MAX = 15; // Reduced from 20 — less travel needed
const ENGINE_THRESHOLD = 7.5;
const TRANSITION_START = 7;
const TRANSITION_END = 8;
const GLITCH_LERP = 0.1;
const PHY_LERP = 0.12;
const SCALE_LERP = 0.12; // Smooth scale interpolation speed — was 0.06

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function globeScale(z: number): number {
  if (z <= 0) return 0.4;
  if (z >= 12) return 5.0; // Screen-filling at max zoom
  return 0.4 + (z / 12) * 4.6;
}

function mapZoomLevel(z: number): number {
  if (z <= 8) return 10;
  if (z >= 15) return 18;
  return 10 + ((z - 8) / 7) * 8;
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const HologramEarth: React.FC<HologramEarthProps> = ({
  gestureStateRef,
  hologramStateRef,
  resetZoomRef,
  children,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const shaderRef = useRef<any>(null);
  const shellRef = useRef<THREE.Mesh>(null);

  // ── Physics state (mutable, no re-renders) ──────
  const physicsRef = useRef({
    rotationX: 0,
    rotationY: 0,
    velocityX: 0,
    velocityY: 0,
    zoom: 2,
    glitchFactor: 0,
    targetGlitchFactor: 0,
    smoothScale: 1.17, // Matches globeScale(zoom=2) — no initial pop
  });

  // ── Pinch state (local rawDelta accumulation) ────
  const wasPinchingRef = useRef(false);
  const lastPinchRawRef = useRef(0);
  const pinchHoldFrames = useRef(0); // frames since pinch started (stabilization)

  // ── Hand calibration state ─────────────────────
  // 手进入画面时，用户必须先张开手指（rawDistance > PINCH_OFF）并保持 3 帧，
  // 校准后才允许捏合缩放。防止手出现瞬间的距离跳变导致缩放失控。
  const calibratingFrames = useRef(0);
  const calibratedRef = useRef(false);
  const lastHandPresentRef = useRef(false);

  // ── Map pan state (MICRO mode drag) ──────────────
  const mapCenterRef = useRef<[number, number]>([114.3055, 30.5928]);

  // ── Mouse drag state ──────────────────────────
  const mouseRef = useRef({
    isDown: false,
    lastX: 0,
    lastY: 0,
    deltaX: 0,
    deltaY: 0,
    wheelDelta: 0,
  });

  // ── Keyboard + Mouse controls ─────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const p = physicsRef.current;
      if (e.key === 'ArrowUp' || e.key === '=') {
        p.zoom = THREE.MathUtils.clamp(p.zoom + 0.5, ZOOM_MIN, ZOOM_MAX);
        console.log('[Key] zoom:', p.zoom.toFixed(2), 'engine:', p.zoom >= ENGINE_THRESHOLD ? 'MICRO' : 'MACRO');
        e.preventDefault();
      }
      if (e.key === 'ArrowDown' || e.key === '-') {
        p.zoom = THREE.MathUtils.clamp(p.zoom - 0.5, ZOOM_MIN, ZOOM_MAX);
        console.log('[Key] zoom:', p.zoom.toFixed(2));
        e.preventDefault();
      }
    };
    const onWheel = (e: WheelEvent) => {
      const p = physicsRef.current;
      const dir = e.deltaY > 0 ? -0.4 : 0.4;
      p.zoom = THREE.MathUtils.clamp(p.zoom + dir, ZOOM_MIN, ZOOM_MAX);
      e.preventDefault();
    };
    const onMouseDown = (e: MouseEvent) => {
      mouseRef.current.isDown = true;
      mouseRef.current.lastX = e.clientX;
      mouseRef.current.lastY = e.clientY;
      mouseRef.current.deltaX = 0;
      mouseRef.current.deltaY = 0;
    };
    const onMouseMove = (e: MouseEvent) => {
      const m = mouseRef.current;
      if (!m.isDown) return;
      m.deltaX = e.clientX - m.lastX;
      m.deltaY = e.clientY - m.lastY;
      m.lastX = e.clientX;
      m.lastY = e.clientY;
    };
    const onMouseUp = () => {
      mouseRef.current.isDown = false;
    };
    window.addEventListener('keydown', handler);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  // ♻️ 预分配 derived state 对象，避免每帧创建新对象
  const hologramStateRef_cache = useRef<HologramState>({
    engine: 'MACRO',
    transitionProgress: 0,
    globeTransform: { scale: 1.17, rotationX: 0, rotationY: 0 },
    mapTarget: { center: [114.3055, 30.5928], zoom: 10, pitch: 50, bearing: 15 },
    glitchFactor: 0,
    zoom: 2,
    calibrated: false,
    calibrating: false,
  });

  // ── Land particle data ──────────────────────────
  const { positions, colors } = useMemo(() => {
    getLandGrid();
    const posList: number[] = [];
    const colorList: number[] = [];
    let count = 0;
    let i = 0;
    while (count < TARGET_COUNT && i < MAX_SAMPLES) {
      i++;
      const theta = (2 * Math.PI * i) / GOLDEN_RATIO;
      const cosPhi = 1 - (2 * (i + 0.5)) / MAX_SAMPLES;
      if (Math.abs(cosPhi) > 0.99) continue;
      const phi = Math.acos(cosPhi);
      if (!isLand(phi, theta)) continue;
      const x = SPHERE_RADIUS * Math.sin(phi) * Math.cos(theta);
      const y = SPHERE_RADIUS * Math.sin(phi) * Math.sin(theta);
      const z = SPHERE_RADIUS * Math.cos(phi);
      posList.push(x, y, z);
      const coastal = isCoast(phi, theta);
      const color = coastal ? COLOR_PURPLE.clone() : COLOR_CYAN.clone();
      colorList.push(color.r, color.g, color.b);
      count++;
    }
    return {
      positions: new Float32Array(posList),
      colors: new Float32Array(colorList),
    };
  }, []);

  // ── Per-frame update ────────────────────────────
  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const p = physicsRef.current;
    const gs = gestureStateRef?.current;

    // ── Check external zoom reset request ──────────
    if (resetZoomRef?.current) {
      p.zoom = 2;
      resetZoomRef.current = false;
    }

    // ── Read gesture input + Hand Calibration ──
    if (gs?.handPresent) {
      p.targetGlitchFactor = gs.isPinching ? 0.8 : 0.2;

      // ── Hand enter/exit tracking ──────────────
      if (!lastHandPresentRef.current) {
        // 手刚进入画面 → 重置校准，必须重新张开手指
        calibratedRef.current = false;
        calibratingFrames.current = 0;
      }
      lastHandPresentRef.current = true;

      // ── Calibration: 用户张开手指（> PINCH_OFF）并保持 3 帧 ──
      if (!calibratedRef.current) {
        if (gs.rawDistance > 0.15) {
          calibratingFrames.current++;
          if (calibratingFrames.current >= 3) {
            calibratedRef.current = true;
          }
        } else {
          calibratingFrames.current = 0;
        }
      }

      // 提前计算 engine 模式，用于区分缩放灵敏度
      const currentEngine: Engine = p.zoom < ENGINE_THRESHOLD ? 'MACRO' : 'MICRO';

      if (gs.isPinching && calibratedRef.current) {
        // ── Pinch zoom（仅在校准后生效）─────────
        // MACRO（地球）：×60 灵敏、无门槛 —— 用户喜欢快
        // MICRO（地图）：×20 慢速 + 5帧稳定期 + 0.002去噪门槛
        if (!wasPinchingRef.current) {
          wasPinchingRef.current = true;
          lastPinchRawRef.current = gs.rawDistance;
          pinchHoldFrames.current = 0;
        }
        pinchHoldFrames.current++;

        const sensitivity = currentEngine === 'MACRO' ? 60 : 20;
        const minDistChange = currentEngine === 'MACRO' ? 0 : 0.002;
        const holdFrames = currentEngine === 'MACRO' ? 0 : 5;

        if (pinchHoldFrames.current > holdFrames) {
          const distChange = lastPinchRawRef.current - gs.rawDistance;
          lastPinchRawRef.current = gs.rawDistance;
          if (distChange > minDistChange) {
            p.zoom = THREE.MathUtils.clamp(
              p.zoom + distChange * sensitivity,
              ZOOM_MIN,
              ZOOM_MAX,
            );
          }
        } else {
          lastPinchRawRef.current = gs.rawDistance;
        }
        p.velocityX *= INERTIA_DECAY;
        p.velocityY *= INERTIA_DECAY;
      } else {
        wasPinchingRef.current = false;

        if (currentEngine === 'MICRO') {
          // ── MICRO mode: drag → pan map ────────────
          const mz = mapZoomLevel(p.zoom);
          const panScale = 0.002 / mz; // degrees per pixel, inversely scaled by zoom
          const dx = gs.rotationDeltaX * panScale;
          const dy = gs.rotationDeltaY * panScale;
          if (Math.abs(dx) > 1e-8 || Math.abs(dy) > 1e-8) {
            mapCenterRef.current[0] -= dx; // right swipe → increase lng → map moves east
            mapCenterRef.current[1] += dy; // swipe up → increase lat → map moves north
            mapCenterRef.current[0] = THREE.MathUtils.clamp(mapCenterRef.current[0], -180, 180);
            mapCenterRef.current[1] = THREE.MathUtils.clamp(mapCenterRef.current[1], -85, 85);
          }
        } else {
          // ── MACRO mode: drag → rotate globe ───────
          p.velocityX = gs.rotationDeltaX * ROTATION_SENSITIVITY;
          p.velocityY = gs.rotationDeltaY * ROTATION_SENSITIVITY;
          p.rotationY += p.velocityX;
          p.rotationX += p.velocityY;
        }
      }
    } else {
      // No hand → inertia decay + reset calibration
      lastHandPresentRef.current = false;
      calibratedRef.current = false;
      calibratingFrames.current = 0;
      p.targetGlitchFactor = 0;
      p.velocityX *= INERTIA_DECAY;
      p.velocityY *= INERTIA_DECAY;
      p.rotationY += p.velocityX;
      p.rotationX += p.velocityY;

      // ── Mouse drag fallback (hand-free) ──────
      const m = mouseRef.current;
      const currentEngine: Engine = p.zoom < ENGINE_THRESHOLD ? 'MACRO' : 'MICRO';
      if (m.isDown) {
        if (currentEngine === 'MICRO') {
          // MICRO: mouse drag → pan map
          const mz = mapZoomLevel(p.zoom);
          const panScale = 0.002 / mz;
          const dx = m.deltaX * panScale;
          const dy = m.deltaY * panScale;
          if (Math.abs(dx) > 1e-10 || Math.abs(dy) > 1e-10) {
            mapCenterRef.current[0] -= dx;
            mapCenterRef.current[1] += dy;
            mapCenterRef.current[0] = THREE.MathUtils.clamp(mapCenterRef.current[0], -180, 180);
            mapCenterRef.current[1] = THREE.MathUtils.clamp(mapCenterRef.current[1], -85, 85);
          }
        } else {
          // MACRO: mouse drag → rotate globe
          p.rotationY += m.deltaX * ROTATION_SENSITIVITY * 50;
          p.rotationX += m.deltaY * ROTATION_SENSITIVITY * 50;
        }
      }
      m.deltaX = 0;
      m.deltaY = 0;
    }

    // ── Glitch interpolation ────────────────────
    p.glitchFactor += (p.targetGlitchFactor - p.glitchFactor) * GLITCH_LERP;

    // ── Smooth scale interpolation ──────────────
    // Provides smooth zoom-in/out animation instead of abrupt jumps
    const targetScale = globeScale(p.zoom);
    p.smoothScale += (targetScale - p.smoothScale) * SCALE_LERP;

    // ── Compute derived state (reuse pre-allocated object) ──
    const engine: Engine = p.zoom < ENGINE_THRESHOLD ? 'MACRO' : 'MICRO';
    const transitionProgress = smoothstep(TRANSITION_START, TRANSITION_END, p.zoom);

    const hs = hologramStateRef_cache.current;
    hs.engine = engine;
    hs.transitionProgress = transitionProgress;
    // Use smoothed scale for animation
    hs.globeTransform.scale = p.smoothScale;
    hs.globeTransform.rotationX = p.rotationX;
    hs.globeTransform.rotationY = p.rotationY;
    hs.mapTarget.center[0] = mapCenterRef.current[0];
    hs.mapTarget.center[1] = mapCenterRef.current[1];
    hs.mapTarget.zoom = mapZoomLevel(p.zoom);
    hs.mapTarget.pitch = 50;
    hs.mapTarget.bearing = 15;
    hs.glitchFactor = p.glitchFactor;
    hs.zoom = p.zoom;
    hs.calibrated = calibratedRef.current;
    hs.calibrating = calibratingFrames.current > 0 && !calibratedRef.current;

    // ── Expose state to parent ──────────────────
    if (hologramStateRef) {
      hologramStateRef.current = hs;
    }

    // ── Apply to Three.js objects ───────────────
    if (shaderRef.current) {
      shaderRef.current.uTime = t;
      shaderRef.current.uGlitchFactor = hs.glitchFactor;
    }

    if (groupRef.current) {
      const gt = hs.globeTransform;
      groupRef.current.scale.setScalar(gt.scale);
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        gt.rotationX,
        PHY_LERP,
      );
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        gt.rotationY,
        PHY_LERP,
      );
    }

    if (shellRef.current) {
      const breathe = Math.sin(t * (1.3 + hs.glitchFactor * 2.5)) * 0.015;
      shellRef.current.scale.setScalar(1.06 + breathe);
    }
  });

  return (
    <group ref={groupRef}>
      <Points positions={positions} colors={colors} stride={3}>
        <PointMaterial
          transparent
          vertexColors
          size={0.024}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </Points>

      <mesh ref={shellRef}>
        <sphereGeometry args={[1.355, 64, 64]} />
        {/* @ts-ignore */}
        <hologramShaderMaterial
          ref={shaderRef}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <gridHelper
        args={[3.3, 22, '#00f3ff', '#9d00ff']}
        rotation={[Math.PI / 2, 0, 0]}
      />

      {children}
    </group>
  );
};
