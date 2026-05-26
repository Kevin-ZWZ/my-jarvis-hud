'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import Script from 'next/script';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

declare global {
  interface Window {
    Hands: new (config: { locateFile: (f: string) => string }) => HandsInstance;
  }
}

interface HandsInstance {
  setOptions(opts: Record<string, unknown>): void;
  onResults(cb: (results: MediaPipeResults) => void): void;
  send(data: { image: HTMLVideoElement }): Promise<void>;
  close(): void;
}

interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

interface MediaPipeResults {
  multiHandLandmarks: NormalizedLandmark[][];
  image: HTMLVideoElement;
}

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

function buildConnectionPairs(): [number, number][] {
  const pairs: [number, number][] = [];
  for (const chain of Object.values(FINGER_CHAINS)) {
    for (let i = 0; i < chain.length - 1; i++) {
      pairs.push([chain[i], chain[i + 1]]);
    }
  }
  for (let i = 0; i < KNUCKLE_RING.length; i++) {
    pairs.push([KNUCKLE_RING[i], KNUCKLE_RING[(i + 1) % KNUCKLE_RING.length]]);
  }
  return pairs;
}

const CONNECTION_PAIRS = buildConnectionPairs();
const NUM_PAIRS         = CONNECTION_PAIRS.length;
const NUM_LANDMARKS     = 21;

const HAND_SCALE     = 2.8;
const CAM_Z          = 2.2;
const VIDEO_W        = 640;
const VIDEO_H        = 480;
const BLOOM_STRENGTH = 2.2;
const BLOOM_RADIUS   = 0.45;
const BLOOM_THRESHOLD = 0.05;

// ────────────────────────────────────────────────────
// EMA Smoother
// ────────────────────────────────────────────────────

class JarvisDataSmoother {
  private readonly alpha = 0.15;
  private previous: Float32Array | null = null;

  smooth(landmarks: Float32Array): Float32Array {
    if (!this.previous || this.previous.length !== landmarks.length) {
      this.previous = new Float32Array(landmarks);
      return new Float32Array(landmarks);
    }
    const out = new Float32Array(landmarks.length);
    for (let i = 0; i < landmarks.length; i++) {
      out[i] = this.alpha * landmarks[i] + (1 - this.alpha) * this.previous[i];
    }
    this.previous = out;
    return new Float32Array(out);
  }

  reset(): void {
    this.previous = null;
  }
}

// ────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────

/** Flatten 21 landmarks into a Float32Array [x0,y0,z0, x1,y1,z1, ...] */
function landmarksToArray(lm: NormalizedLandmark[]): Float32Array {
  const arr = new Float32Array(NUM_LANDMARKS * 3);
  for (let i = 0; i < NUM_LANDMARKS; i++) {
    const j = i * 3;
    arr[j]     = (lm[i].x - 0.5) * HAND_SCALE;
    arr[j + 1] = (0.5 - lm[i].y) * HAND_SCALE;
    arr[j + 2] = (lm[i].z + 0.1) * HAND_SCALE * 0.5;
  }
  return arr;
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

interface JarvisHandLatticeProps {
  /**
   * Ref to the gesture state. When provided, HandLattice reads landmarks + handPresent
   * directly from this ref in its render loop — zero React re-renders.
   * When undefined, runs standalone with its own camera + MediaPipe pipeline.
   */
  gestureStateRef?: React.MutableRefObject<{
    landmarks: Float32Array | null;
    handPresent: boolean;
  } | null>;
}

export const JarvisHandLattice: React.FC<JarvisHandLatticeProps> = ({
  gestureStateRef,
}) => {
  const isEmbedded = gestureStateRef !== undefined;

  const containerRef   = useRef<HTMLDivElement>(null);
  const canvasRef      = useRef<HTMLCanvasElement>(null);
  const videoRef       = useRef<HTMLVideoElement>(null);
  const handsRef       = useRef<HandsInstance | null>(null);
  const sceneRef       = useRef<THREE.Scene | null>(null);
  const cameraRef      = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef    = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef    = useRef<EffectComposer | null>(null);
  const bloomRef       = useRef<UnrealBloomPass | null>(null);
  const lineMeshRef    = useRef<THREE.LineSegments | null>(null);
  const pointMeshRef   = useRef<THREE.Points | null>(null);
  const smootherRef    = useRef<JarvisDataSmoother>(new JarvisDataSmoother());
  const rafRef         = useRef<number>(0);
  const streamRef      = useRef<MediaStream | null>(null);

  const [scriptsReady, setScriptsReady] = useState(false);

  // ── Poll for already-loaded scripts (HMR, standalone only) ─
  useEffect(() => {
    if (isEmbedded) return;
    if (typeof window !== 'undefined' && (window as any).Hands) {
      setScriptsReady(true);
    }
  }, [isEmbedded]);

  // ── Three.js init ────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    // Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Camera
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const camera = new THREE.PerspectiveCamera(45, w / Math.max(h, 1), 0.1, 10);
    camera.position.set(0, 0, CAM_Z);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    // Renderer — CRITICAL: canvas passed explicitly, no appendChild
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    rendererRef.current = renderer;

    // Post-processing
    const renderPass = new RenderPass(scene, camera);
    renderPass.clearAlpha = 0;
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      BLOOM_STRENGTH,
      BLOOM_RADIUS,
      BLOOM_THRESHOLD,
    );
    bloomRef.current = bloomPass;

    const composer = new EffectComposer(renderer);
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composerRef.current = composer;

    // Line geometry — pre-allocated
    const linePositions = new Float32Array(NUM_PAIRS * 2 * 3);
    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeom.setDrawRange(0, 0);

    const lineColor = new THREE.Color('#00f3ff').multiplyScalar(1.5);
    const lineMat = new THREE.LineBasicMaterial({
      color: lineColor,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    });
    const lines = new THREE.LineSegments(lineGeom, lineMat);
    lines.frustumCulled = false;
    scene.add(lines);
    lineMeshRef.current = lines;

    // Point geometry — pre-allocated
    const pointPositions = new Float32Array(NUM_LANDMARKS * 3);
    const pointGeom = new THREE.BufferGeometry();
    pointGeom.setAttribute('position', new THREE.BufferAttribute(pointPositions, 3));
    pointGeom.setDrawRange(0, 0);

    const pointColor = new THREE.Color('#00f3ff').multiplyScalar(1.5);
    const pointMat = new THREE.PointsMaterial({
      color: pointColor,
      size: 0.04,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    });
    const points = new THREE.Points(pointGeom, pointMat);
    points.frustumCulled = false;
    scene.add(points);
    pointMeshRef.current = points;

    return () => {
      renderer.dispose();
      renderPass.dispose();
      bloomPass.dispose();
      (composer as any).dispose?.();
      lineGeom.dispose();
      lineMat.dispose();
      pointGeom.dispose();
      pointMat.dispose();
    };
  }, []);

  // ── Resize handler ───────────────────────────────
  useEffect(() => {
    const onResize = () => {
      const container = containerRef.current;
      const renderer  = rendererRef.current;
      const camera    = cameraRef.current;
      const composer  = composerRef.current;
      const bloom     = bloomRef.current;
      if (!container || !renderer || !camera) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      composer?.setSize(w, h);
      bloom?.setSize(w, h);
    };

    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ── Init MediaPipe Hands (standalone only) ────────
  useEffect(() => {
    if (isEmbedded) return;
    if (!scriptsReady || typeof window === 'undefined') return;

    const HandsClass = (window as any).Hands as new (...args: any[]) => HandsInstance;
    if (!HandsClass) return;

    const hands = new HandsClass({
      locateFile: (file: string) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.5,
    });

    handsRef.current = hands;

    return () => {
      hands.close();
      handsRef.current = null;
    };
  }, [isEmbedded, scriptsReady]);

  // ── Update geometries from landmarks (shared helper) ─
  const updateGeometries = useCallback((landmarks: Float32Array | null) => {
    const lines  = lineMeshRef.current;
    const points = pointMeshRef.current;
    if (!lines || !points) return;

    if (!landmarks) {
      lines.geometry.setDrawRange(0, 0);
      points.geometry.setDrawRange(0, 0);
      smootherRef.current.reset();
      return;
    }

    const sm = smootherRef.current.smooth(landmarks);

    const linePos = lines.geometry.attributes.position as THREE.BufferAttribute;
    for (let p = 0; p < NUM_PAIRS; p++) {
      const [a, b] = CONNECTION_PAIRS[p];
      const vi = p * 2;
      linePos.setXYZ(vi,     sm[a * 3], sm[a * 3 + 1], sm[a * 3 + 2]);
      linePos.setXYZ(vi + 1, sm[b * 3], sm[b * 3 + 1], sm[b * 3 + 2]);
    }
    linePos.needsUpdate = true;
    lines.geometry.setDrawRange(0, NUM_PAIRS * 2);

    const ptPos = points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < NUM_LANDMARKS; i++) {
      ptPos.setXYZ(i, sm[i * 3], sm[i * 3 + 1], sm[i * 3 + 2]);
    }
    ptPos.needsUpdate = true;
    points.geometry.setDrawRange(0, NUM_LANDMARKS);
  }, []);

  // ── Standalone: per-frame MediaPipe results callback ─
  const onResults = useCallback((results: MediaPipeResults) => {
    if (!results.multiHandLandmarks?.length) {
      updateGeometries(null);
      return;
    }
    const raw = landmarksToArray(results.multiHandLandmarks[0]);
    updateGeometries(raw);
  }, [updateGeometries]);

  // ── Wire onResults → Hands (standalone only) ──────
  useEffect(() => {
    if (isEmbedded) return;
    const hands = handsRef.current;
    if (!hands) return;
    hands.onResults(onResults);
  }, [isEmbedded, onResults]);

  // ── Camera + MediaPipe loop (standalone) / Render-only loop (embedded) ─
  useEffect(() => {
    // Embedded: render loop reads landmarks from gestureStateRef each frame
    if (isEmbedded) {
      let cancelled = false;
      let hadHand = false;
      const loop = () => {
        if (cancelled) return;
        const gs = gestureStateRef?.current;
        const hasHand = !!(gs?.handPresent && gs.landmarks);

        if (hasHand) {
          updateGeometries(gs!.landmarks!);
        }

        const renderer = rendererRef.current;
        const composer = composerRef.current;
        const scene    = sceneRef.current;
        const camera   = cameraRef.current;

        if (renderer && scene && camera && composer) {
          if (hasHand) {
            composer.render();
            hadHand = true;
          } else if (hadHand) {
            // Hand just disappeared — clear to transparent
            renderer.clear();
            hadHand = false;
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
      return () => {
        cancelled = true;
        cancelAnimationFrame(rafRef.current);
      };
    }

    // Standalone: full camera + MediaPipe pipeline
    if (!scriptsReady) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: VIDEO_W },
            height: { ideal: VIDEO_H },
            facingMode: 'user',
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        video.srcObject = stream;
        video.width   = VIDEO_W;
        video.height  = VIDEO_H;
        await video.play();

        const loop = async () => {
          if (cancelled) return;

          const hands  = handsRef.current;
          const renderer  = rendererRef.current;
          const scene     = sceneRef.current;
          const camera    = cameraRef.current;
          const composer  = composerRef.current;

          if (hands && video.readyState >= 2 && video.videoWidth > 0) {
            await hands.send({ image: video });
          }

          if (renderer && scene && camera && composer) {
            composer.render();
          }

          rafRef.current = requestAnimationFrame(loop);
        };

        loop();
      } catch {
        // Camera permission denied or unavailable
      }
    };

    start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (video.srcObject) {
        video.srcObject = null;
      }
    };
  }, [isEmbedded, scriptsReady]);

  // ── Render ───────────────────────────────────────
  return (
    <>
      {/* MediaPipe scripts (standalone only) */}
      {!isEmbedded && (
        <Script
          src="https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js"
          strategy="afterInteractive"
          onLoad={() => setScriptsReady(true)}
        />
      )}

      <div
        ref={containerRef}
        className="relative w-full h-full overflow-hidden bg-transparent"
      >
        {/* Hidden video — powers MediaPipe (standalone only) */}
        {!isEmbedded && (
          <video
            ref={videoRef}
            className="absolute inset-0 w-full h-full object-cover opacity-0"
            playsInline
            muted
            autoPlay
          />
        )}

        {/* Three.js canvas — alpha:true, transparent bg, explicitly positioned */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 25 }}
        />
      </div>
    </>
  );
};
