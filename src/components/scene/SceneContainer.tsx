import React, { useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import { HologramEarth, HologramState } from './HologramEarth';
import { HandTrackingLattice } from './HandTrackingLattice';
import { JarvisArmorLayer } from './JarvisArmorLayer';
import { TransitionEffect } from '../engine/TransitionEffect';
import type { JarvisGestureState } from '../../hooks/useJarvisGesture';

// 🚀 动态导入 MapLibre — 只有进入 MICRO（城市地图）模式时才加载
const HologramMapContainer = dynamic(
  () => import('../map/HologramMapContainer').then((m) => ({ default: m.HologramMapContainer })),
  { ssr: false },
);

interface SceneContainerProps {
  gestureStateRef?: React.MutableRefObject<JarvisGestureState | null>;
  zoomStateRef?: React.MutableRefObject<HologramState | null>;
  resetZoomRef?: React.MutableRefObject<boolean>;
  showArmor?: boolean;
  bloomIntensity?: number;
  gestureEnabled?: boolean;
}

export const SceneContainer: React.FC<SceneContainerProps> = ({
  gestureStateRef,
  zoomStateRef: externalZoomRef,
  resetZoomRef,
  showArmor = false,
  bloomIntensity = 1.2,
  gestureEnabled = true,
}) => {
  // Internal hologram state ref — tracks engine mode, zoom, etc.
  const internalHologramRef = useRef<HologramState | null>(null);
  const hologramRef = externalZoomRef || internalHologramRef;

  // Snapshot engine mode from ref each render (won't trigger extra re-renders)
  const engine = hologramRef.current?.engine || 'MACRO';
  const transitionProgress = hologramRef.current?.transitionProgress || 0;
  const zoom = hologramRef.current?.zoom ?? 2;

  // Transition active when zoom is around the threshold band
  const inTransition = zoom > 6.8 && zoom < 8.2;

  // Memoize HologramEarth — should only mount once
  const earthComponent = useMemo(() => (
    <HologramEarth
      gestureStateRef={gestureStateRef}
      hologramStateRef={hologramRef}
      resetZoomRef={resetZoomRef}
    />
  ), [gestureStateRef, hologramRef, resetZoomRef]);

  return (
    <div className="absolute inset-0 w-full h-full">
      {/* MACRO mode: Globe visible */}
      <div
        style={{
          opacity: 1 - transitionProgress,
          pointerEvents: engine === 'MACRO' ? 'auto' : 'none',
          position: 'absolute',
          inset: 0,
        }}
      >
        <Canvas
          frameloop={'always'}
          camera={{ position: [0, 0, 4.5], fov: 45 }}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.2,
          }}
        >
          <ambientLight intensity={0.2} />
          <pointLight position={[10, 10, 10]} intensity={1.5} />

          {earthComponent}

          {gestureEnabled && (
            <HandTrackingLattice gestureStateRef={gestureStateRef} />
          )}

          {/* ═══ 全息战甲层（独立，零侵入） ═══ */}
          <JarvisArmorLayer visible={showArmor} />

          <EffectComposer>
            <Bloom
              intensity={bloomIntensity}
              luminanceThreshold={0.05}
              luminanceSmoothing={0.9}
              mipmapBlur
            />
          </EffectComposer>
        </Canvas>
      </div>

      {/* MICRO mode: City map — full-screen overlay */}
      {engine === 'MICRO' && (
        <div className="absolute inset-0 z-10">
          <HologramMapContainer
            visible
            zoomStateRef={hologramRef as React.MutableRefObject<any>}
          />
        </div>
      )}

      {/* Transition particle storm overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 5,
          pointerEvents: 'none',
          opacity: inTransition ? 1 : 0,
          transition: 'opacity 0.3s',
        }}
      >
        <TransitionEffect
          progress={transitionProgress}
          active={inTransition}
        />
      </div>
    </div>
  );
};
