'use client';

import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { JarvisGestureState } from '../../hooks/useJarvisGesture';

// ────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────

const FINGER_CHAINS: Record<string, number[]> = {
  thumb:  [0, 1, 2, 3, 4],
  index:  [0, 5, 6, 7, 8],
  middle: [0, 9, 10, 11, 12],
  ring:   [0, 13, 14, 15, 16],
  pinky:  [0, 17, 18, 19, 20],
};
const KNUCKLE_RING = [5, 9, 13, 17];

function buildPairs(): [number, number][] {
  const p: [number, number][] = [];
  for (const c of Object.values(FINGER_CHAINS))
    for (let i = 0; i < c.length - 1; i++) p.push([c[i], c[i + 1]]);
  for (let i = 0; i < KNUCKLE_RING.length; i++)
    p.push([KNUCKLE_RING[i], KNUCKLE_RING[(i + 1) % KNUCKLE_RING.length]]);
  return p;
}
const CONNECTION_PAIRS = buildPairs();
const NUM_PAIRS = CONNECTION_PAIRS.length;
const NUM_LANDMARKS = 21;
const HAND_SCALE = 2.8;

// EMA smoother
const EMA_ALPHA = 0.15;
class GestureSmoother {
  private prev: Float32Array | null = null;
  smooth(v: Float32Array): Float32Array {
    if (!this.prev || this.prev.length !== v.length) {
      this.prev = new Float32Array(v);
      return new Float32Array(v);
    }
    const o = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) o[i] = EMA_ALPHA * v[i] + (1 - EMA_ALPHA) * this.prev![i];
    this.prev = o;
    return new Float32Array(o);
  }
  reset() { this.prev = null; }
}

/** Convert normalized landmarks to 3D scene space. */
function landmarksTo3D(src: Float32Array, dst: Float32Array, srcOffset: number = 0) {
  for (let i = 0; i < 21; i++) {
    const si = i * 3 + srcOffset;
    const di = i * 3;
    dst[di]     = (0.5 - src[si]) * HAND_SCALE;       // X: flip mirror to match camera scaleX(-1)
    dst[di + 1] = (0.5 - src[si + 1]) * HAND_SCALE;
    dst[di + 2] = (src[si + 2] + 0.1) * HAND_SCALE * 0.5;
  }
}

/** Write smoothed landmarks into line and point buffer attributes. */
function updateHandGeometry(
  sm: Float32Array,
  lineAttr: THREE.BufferAttribute,
  pointAttr: THREE.BufferAttribute,
  pairOffset: number,  // which pair index to start writing lines at
  pointOffset: number, // which point index to start writing points at
) {
  for (let p = 0; p < NUM_PAIRS; p++) {
    const [a, b] = CONNECTION_PAIRS[p];
    const vi = (pairOffset + p) * 2;
    lineAttr.setXYZ(vi,     sm[a * 3], sm[a * 3 + 1], sm[a * 3 + 2]);
    lineAttr.setXYZ(vi + 1, sm[b * 3], sm[b * 3 + 1], sm[b * 3 + 2]);
  }
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    pointAttr.setXYZ(pointOffset + i, sm[i * 3], sm[i * 3 + 1], sm[i * 3 + 2]);
  }
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

interface HandTrackingLatticeProps {
  gestureStateRef?: React.MutableRefObject<JarvisGestureState | null>;
}

export const HandTrackingLattice: React.FC<HandTrackingLatticeProps> = ({ gestureStateRef }) => {
  const lineRef = useRef<THREE.LineSegments>(null);
  const pointRef = useRef<THREE.Points>(null);
  const smoother1 = useRef(new GestureSmoother());
  const smoother2 = useRef(new GestureSmoother());

  // Pre-allocated buffers: 2 hands × 21 landmarks × 3 coords
  const rawBuf1 = useRef(new Float32Array(NUM_LANDMARKS * 3));
  const rawBuf2 = useRef(new Float32Array(NUM_LANDMARKS * 3));

  // Pre-allocate geometries for 2 hands (2× the pairs and points)
  const linePosAttr = useMemo(() => {
    const arr = new Float32Array(NUM_PAIRS * 2 * 3 * 2); // 2 hands × pairs × vertices × coords
    return new THREE.BufferAttribute(arr, 3);
  }, []);
  const pointPosAttr = useMemo(() => {
    const arr = new Float32Array(NUM_LANDMARKS * 3 * 2); // 2 hands × landmarks × coords
    return new THREE.BufferAttribute(arr, 3);
  }, []);

  useFrame(() => {
    const gs = gestureStateRef?.current;
    const hasHand = !!(gs?.handPresent && gs?.landmarks);
    const handCount = gs?.handCount || 0;

    const lines = lineRef.current;
    const points = pointRef.current;
    if (!lines || !points) return;

    if (!hasHand) {
      lines.geometry.setDrawRange(0, 0);
      points.geometry.setDrawRange(0, 0);
      smoother1.current.reset();
      smoother2.current.reset();
      return;
    }

    const lm = gs!.landmarks!;
    const raw1 = rawBuf1.current;
    const raw2 = rawBuf2.current;
    const lp = lines.geometry.attributes.position as THREE.BufferAttribute;
    const pp = points.geometry.attributes.position as THREE.BufferAttribute;

    // ── Hand 1 ──
    landmarksTo3D(lm, raw1, 0);
    const sm1 = smoother1.current.smooth(raw1);
    updateHandGeometry(sm1, lp, pp, 0, 0);

    // ── Hand 2 (if present) ──
    if (handCount >= 2 && gs!.secondLandmarks) {
      landmarksTo3D(gs!.secondLandmarks!, raw2, 0);
      const sm2 = smoother2.current.smooth(raw2);
      updateHandGeometry(sm2, lp, pp, NUM_PAIRS, NUM_LANDMARKS);
      lines.geometry.setDrawRange(0, NUM_PAIRS * 2 * 2);
      points.geometry.setDrawRange(0, NUM_LANDMARKS * 2);
    } else {
      smoother2.current.reset();
      lines.geometry.setDrawRange(0, NUM_PAIRS * 2);
      points.geometry.setDrawRange(0, NUM_LANDMARKS);
    }

    lp.needsUpdate = true;
    pp.needsUpdate = true;
  });

  const lineColor = useMemo(() => new THREE.Color('#00f3ff').multiplyScalar(1.5), []);
  const pointColor = useMemo(() => new THREE.Color('#00f3ff').multiplyScalar(1.5), []);

  return (
    <>
      <lineSegments ref={lineRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" {...linePosAttr} />
        </bufferGeometry>
        <lineBasicMaterial
          color={lineColor}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          transparent
          opacity={0.85}
        />
      </lineSegments>

      <points ref={pointRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" {...pointPosAttr} />
        </bufferGeometry>
        <pointsMaterial
          color={pointColor}
          size={0.04}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          transparent
          opacity={0.85}
          sizeAttenuation
        />
      </points>
    </>
  );
};
