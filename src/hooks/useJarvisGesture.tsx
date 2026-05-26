'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import Script from 'next/script';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

/** Per-frame gesture state */
export interface JarvisGestureState {
  handPresent: boolean;
  handCount: 0 | 1 | 2;
  /** Raw thumb–index Euclidean distance (single hand pinch). */
  rawDistance: number;
  /** EMA-smoothed thumb–index distance. */
  smoothedDistance: number;
  /** Pinch lock state (hysteresis). */
  isPinching: boolean;
  /**
   * Zoom delta this frame.
   * - 1 hand pinch: fingers closing → positive
   * - 2 hands: hands spreading apart → positive (= zoom in)
   */
  zoomDelta: number;
  /** Inter-hand distance (palm center distance, normalized 0..1). */
  handsDistance: number;
  /** Smoothed inter-hand distance. */
  smoothedHandsDistance: number;
  cursorX: number;
  cursorY: number;
  rotationDeltaX: number;
  rotationDeltaY: number;
  /** 21 landmarks for hand 1 (63 floats). */
  landmarks: Float32Array | null;
  /** 21 landmarks for hand 2 (63 floats), only valid when handCount >= 2. */
  secondLandmarks: Float32Array | null;
}

const DEFAULT_STATE: JarvisGestureState = {
  handPresent: false,
  handCount: 0,
  rawDistance: 0,
  smoothedDistance: 1,
  isPinching: false,
  zoomDelta: 0,
  handsDistance: 0,
  smoothedHandsDistance: 0,
  cursorX: 0,
  cursorY: 0,
  rotationDeltaX: 0,
  rotationDeltaY: 0,
  landmarks: null,
  secondLandmarks: null,
};

export type CameraStatus = 'initializing' | 'active' | 'denied';

interface UseJarvisGestureReturn {
  stateRef: React.MutableRefObject<JarvisGestureState>;
  scriptsReady: boolean;
  nodes: React.ReactNode;
  /** Exposed video element ref — for ObjectScanner to read frames */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Camera stream — for passthrough display to clone */
  stream: MediaStream | null;
  /** Camera stream state */
  cameraStatus: CameraStatus;
}

// ────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────

const EMA_ALPHA = 0.25;
const PINCH_ON = 0.10;
const PINCH_OFF = 0.15;
const VIDEO_W = 640;
const VIDEO_H = 480;

// MediaPipe hand landmark indices
const PALM_INDICES = [0, 5, 9, 13, 17]; // wrist + knuckles

/**
 * Calculate palm center from landmarks.
 * Returns { x, y } in normalized space.
 */
function palmCenter(lm: any, idxOffset: number = 0): { x: number; y: number } {
  let x = 0, y = 0;
  for (const i of PALM_INDICES) {
    const j = i * 3 + idxOffset;
    x += lm[j];
    y += lm[j + 1];
  }
  return { x: x / PALM_INDICES.length, y: y / PALM_INDICES.length };
}

// ────────────────────────────────────────────────────
// Hook
// ────────────────────────────────────────────────────

export function useJarvisGesture(): UseJarvisGestureReturn {
  const stateRef = useRef<JarvisGestureState>({ ...DEFAULT_STATE });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handsRef = useRef<any>(null);
  const rafRef = useRef<number>(0);
  const lastCursorRef = useRef<{ x: number; y: number } | null>(null);
  const prevSmoothRef = useRef<number>(1);
  const prevHandsDistRef = useRef<number>(0);

  const [handsScriptReady, setHandsScriptReady] = useState(false);
  const [cameraScriptReady, setCameraScriptReady] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('initializing');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const scriptsReady = handsScriptReady && cameraScriptReady;

  // Poll for already-loaded scripts (HMR)
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).Hands) {
      setHandsScriptReady(true);
      setCameraScriptReady(true);
    }
  }, []);

  const screenSize = useCallback(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1920,
    h: typeof window !== 'undefined' ? window.innerHeight : 1080,
  }), []);

  /**
   * Copy raw landmarks from MediaPipe results into our Float32Array.
   */
  const copyLandmarks = (lmArray: any[], dest: Float32Array, offset: number = 0) => {
    for (let i = 0; i < 21; i++) {
      const j = i * 3 + offset;
      dest[j]     = lmArray[i].x;
      dest[j + 1] = lmArray[i].y;
      dest[j + 2] = lmArray[i].z;
    }
  };

  // ── Per-frame processor ──
  const onResults = useCallback(
    (results: any) => {
      const s = stateRef.current;
      const { w, h } = screenSize();
      const numHands: 0 | 1 | 2 = Math.min(results.multiHandLandmarks?.length || 0, 2) as 0 | 1 | 2;

      if (numHands === 0) {
        s.handCount = 0;
        s.handPresent = false;
        s.landmarks = null;
        s.secondLandmarks = null;
        s.zoomDelta = 0;
        s.rotationDeltaX = 0;
        s.rotationDeltaY = 0;
        lastCursorRef.current = null;
        return;
      }

      const lm0 = results.multiHandLandmarks[0];

      // ── Copy hand 1 landmarks ──
      if (!s.landmarks || s.landmarks.length !== 63) {
        s.landmarks = new Float32Array(63);
      }
      copyLandmarks(lm0, s.landmarks);

      // Hand 1: thumb + index for pinch detection
      const thumb = lm0[4];
      const index = lm0[8];
      const rawDist = Math.hypot(index.x - thumb.x, index.y - thumb.y);
      s.rawDistance = rawDist;

      const wasPresent = s.handPresent;
      const wasHandPresent = s.handPresent;

      // Initialize EMA
      if (!wasHandPresent) {
        s.smoothedDistance = rawDist;
        prevSmoothRef.current = rawDist;
      } else {
        s.smoothedDistance = EMA_ALPHA * rawDist + (1 - EMA_ALPHA) * s.smoothedDistance;
      }

      // Hysteresis pinch state machine
      const wasPinching = s.isPinching;
      if (!wasPinching && s.smoothedDistance < PINCH_ON) {
        s.isPinching = true;
      } else if (wasPinching && s.smoothedDistance > PINCH_OFF) {
        s.isPinching = false;
      }

      // Cursor
      const cx = index.x * w;
      const cy = index.y * h;

      // ── Handle second hand if present ──
      if (numHands >= 2) {
        const lm1 = results.multiHandLandmarks[1];

        // Copy hand 2 landmarks
        if (!s.secondLandmarks || s.secondLandmarks.length !== 63) {
          s.secondLandmarks = new Float32Array(63);
        }
        copyLandmarks(lm1, s.secondLandmarks);

        // Calculate palm centers for inter-hand distance
        // (Hand 1 palm + Hand 2 palm = distance)
        const p1 = { x: 0, y: 0 };
        const p2 = { x: 0, y: 0 };
        for (const i of PALM_INDICES) {
          p1.x += lm0[i].x; p1.y += lm0[i].y;
          p2.x += lm1[i].x; p2.y += lm1[i].y;
        }
        p1.x /= PALM_INDICES.length; p1.y /= PALM_INDICES.length;
        p2.x /= PALM_INDICES.length; p2.y /= PALM_INDICES.length;

        const hDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        s.handsDistance = hDist;

        // Initialize or smooth
        if (!wasHandPresent) {
          s.smoothedHandsDistance = hDist;
          prevHandsDistRef.current = hDist;
        } else {
          s.smoothedHandsDistance = EMA_ALPHA * hDist + (1 - EMA_ALPHA) * s.smoothedHandsDistance;
        }

        // 2-hand mode: delta computed in wrapper
        s.rotationDeltaX = 0;
        s.rotationDeltaY = 0;
        s.isPinching = false; // No pinch state in 2-hand mode
      } else {
        // Single hand: compute rotation deltas
        if (s.isPinching && wasPinching) {
          s.rotationDeltaX = 0;
          s.rotationDeltaY = 0;
        } else if (!s.isPinching && lastCursorRef.current) {
          s.rotationDeltaX = cx - lastCursorRef.current.x;
          s.rotationDeltaY = cy - lastCursorRef.current.y;
        } else {
          s.rotationDeltaX = 0;
          s.rotationDeltaY = 0;
        }
        s.secondLandmarks = null;
      }

      s.cursorX = cx;
      s.cursorY = cy;
      s.handCount = numHands;
      s.handPresent = true;
      lastCursorRef.current = { x: cx, y: cy };
    },
    [screenSize],
  );

  // Wrapper: inject zoomDelta calculation
  const onResultsWrapper = useCallback(
    (results: any) => {
      const prevSmooth = prevSmoothRef.current;
      const prevHandsDist = prevHandsDistRef.current;

      onResults(results);

      const s = stateRef.current;

      if (s.handCount >= 2) {
        // 2-hand zoom: hands spreading = zoom in
        s.zoomDelta = (s.smoothedHandsDistance - prevHandsDist) * 8;
        prevHandsDistRef.current = s.smoothedHandsDistance;
        prevSmoothRef.current = s.smoothedDistance;
      } else if (s.isPinching && s.handPresent) {
        // 1-hand pinch zoom — use RAW distance delta for instant response
        const rawDelta = prevSmooth - s.rawDistance;
        s.zoomDelta = rawDelta * 3;
        if (Math.abs(s.zoomDelta) > 0.01) {
          console.log('[Zoom] pinch raw=', s.rawDistance.toFixed(3), 'delta=', s.zoomDelta.toFixed(3));
        }
        prevSmoothRef.current = s.rawDistance;
      } else {
        s.zoomDelta = 0;
        prevSmoothRef.current = s.smoothedDistance;
      }
    },
    [onResults],
  );

  // ── Init MediaPipe Hands ──
  useEffect(() => {
    if (!scriptsReady || typeof window === 'undefined') return;
    const HandsClass = (window as any).Hands;
    if (!HandsClass) return;

    const hands = new HandsClass({
      locateFile: (file: string) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.5,
    });

    hands.onResults(onResultsWrapper);
    handsRef.current = hands;

    return () => {
      hands.close();
      handsRef.current = null;
    };
  }, [scriptsReady, onResultsWrapper]);

  // ── Camera (starts IMMEDIATELY, no dependency on CDN scripts) ──
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;

    const start = async () => {
      try {
        setCameraStatus('initializing');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: VIDEO_W },
            height: { ideal: VIDEO_H },
            facingMode: 'user',
          },
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.srcObject = stream;
        video.width = VIDEO_W;
        video.height = VIDEO_H;
        await video.play();
        setStream(stream);
        setCameraStatus('active');
      } catch (err) {
        console.warn('[JarvisGesture] Camera unavailable:', err);
        setCameraStatus('denied');
      }
    };
    start();

    return () => {
      cancelled = true;
      const s = video.srcObject as MediaStream | null;
      s?.getTracks().forEach((t) => t.stop());
      setStream(null);
    };
  }, []);

  // ── MediaPipe frame loop (only when scripts are loaded) ──
  useEffect(() => {
    if (!scriptsReady) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    const process = async () => {
      if (cancelled) return;
      if (handsRef.current && video.readyState >= 2 && video.videoWidth > 0) {
        await handsRef.current.send({ image: video });
      }
      rafRef.current = requestAnimationFrame(process);
    };
    process();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
    };
  }, [scriptsReady]);

  const nodes = (
    <>
      <Script
        src="https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js"
        strategy="afterInteractive"
        onLoad={() => setCameraScriptReady(true)}
      />
      <Script
        src="https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js"
        strategy="afterInteractive"
        onLoad={() => setHandsScriptReady(true)}
      />
      <video
        ref={videoRef}
        className="fixed top-0 left-0 opacity-0 pointer-events-none -z-10"
        style={{ width: VIDEO_W, height: VIDEO_H }}
        playsInline
        muted
        autoPlay
      />
    </>
  );

  return { stateRef, scriptsReady, nodes, videoRef, stream, cameraStatus };
}
