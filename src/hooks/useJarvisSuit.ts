'use client';

import { useRef } from 'react';
import type { JarvisGestureState } from './useJarvisGesture';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

export interface SuitGestureState {
  /** Index finger pointing (extended, others curled). */
  isPointing: boolean;
  /** Screen position of index tip. */
  cursorX: number;
  cursorY: number;
  /** Per-frame swipe delta on Y axis. */
  swipeDeltaY: number;
  /** Whether a swipe-up just completed. */
  swipeUp: boolean;
  /** Whether a swipe-down just completed. */
  swipeDown: boolean;
}

// ────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────

const SWIPE_THRESHOLD = 80; // pixels — minimum cursor movement to count as a swipe

// ────────────────────────────────────────────────────
// Hook
// ────────────────────────────────────────────────────

export function useJarvisSuit(
  gestureStateRef: React.MutableRefObject<JarvisGestureState>,
): SuitGestureState {
  // Track accumulated swipe distance (reset when direction reverses)
  const swipeAccumRef = useRef(0);
  const lastPointerYRef = useRef(0);
  const hasSwipeUpRef = useRef(false);
  const hasSwipeDownRef = useRef(false);

  const gs = gestureStateRef.current;
  if (!gs.handPresent || !gs.landmarks) {
    swipeAccumRef.current = 0;
    return {
      isPointing: false,
      cursorX: 0,
      cursorY: 0,
      swipeDeltaY: 0,
      swipeUp: false,
      swipeDown: false,
    };
  }

  const lm = gs.landmarks;

  // Landmark Y offsets (normalized 0..1, 0 = top)
  const indexTip = lm[25];   // landmark 8, y
  const middleTip = lm[37];  // landmark 12, y
  const ringTip = lm[49];    // landmark 16, y
  const pinkyTip = lm[61];   // landmark 20, y

  // Landmark Z offsets (positive = closer to camera)
  const indexTipZ = lm[26];
  const middleTipZ = lm[38];

  // Pointing detection: index finger extended higher than other fingers
  // and closer to camera than middle finger
  const isPointing =
    indexTip < middleTip - 0.03 &&
    indexTip < ringTip - 0.02 &&
    indexTip < pinkyTip - 0.02 &&
    indexTipZ > middleTipZ - 0.02;

  // Swipe detection using cursor position
  const cursorY = gs.cursorY;
  const swipeDeltaY = cursorY - lastPointerYRef.current;
  lastPointerYRef.current = cursorY;

  // Accumulate swipe distance, reset on direction change
  const prevAccum = swipeAccumRef.current;
  if (swipeDeltaY > 0 && prevAccum < 0) {
    swipeAccumRef.current = 0; // direction changed to down
  } else if (swipeDeltaY < 0 && prevAccum > 0) {
    swipeAccumRef.current = 0; // direction changed to up
  }
  swipeAccumRef.current += swipeDeltaY;

  // Fire swipe events when threshold is crossed, then reset
  let swipeUp = false;
  let swipeDown = false;

  if (swipeAccumRef.current > SWIPE_THRESHOLD) {
    swipeDown = true;
    swipeAccumRef.current = 0;
  } else if (swipeAccumRef.current < -SWIPE_THRESHOLD) {
    swipeUp = true;
    swipeAccumRef.current = 0;
  }

  return {
    isPointing,
    cursorX: gs.cursorX,
    cursorY,
    swipeDeltaY,
    swipeUp,
    swipeDown,
  };
}
