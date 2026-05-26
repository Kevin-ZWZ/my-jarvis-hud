'use client';

import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

interface JarvisArmorLayerProps {
  visible: boolean;
}

// ────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────

const COLOR_CORE = '#00f3ff';
const COLOR_SCAN = '#ff3366';

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const JarvisArmorLayer: React.FC<JarvisArmorLayerProps> = ({ visible }) => {
  const groupRef = useRef<THREE.Group>(null);
  const wireframeRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const scanRingRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!visible) return;
    const t = clock.getElapsedTime();

    // 战甲组缓慢自转，与地球/地图完全解耦
    if (groupRef.current) {
      groupRef.current.rotation.y = t * 0.15;
      groupRef.current.position.y = Math.sin(t * 0.8) * 0.05;
    }

    // 全息线框呼吸闪烁
    if (wireframeRef.current) {
      const mat = wireframeRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.08 + Math.sin(t * 3) * 0.05;
    }

    // 底座光圈缩放脉冲
    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 2) * 0.08;
      ringRef.current.scale.setScalar(pulse);
    }

    // 扫描圈从下到上循环
    if (scanRingRef.current) {
      const y = ((t * 0.6) % 4) - 2;
      scanRingRef.current.position.y = y;
      const mat = scanRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.6 - Math.abs(y) * 0.15;
    }
  });

  if (!visible) return null;

  return (
    <group ref={groupRef} position={[0, -0.5, 0]}>
      {/* ═══ 全息战甲占位：粒子线框球体 ═══ */}
      <mesh ref={wireframeRef}>
        <icosahedronGeometry args={[1.2, 2]} />
        <meshBasicMaterial
          color={COLOR_CORE}
          wireframe
          transparent
          opacity={0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* 内部发光核心 */}
      <mesh>
        <sphereGeometry args={[0.3, 16, 16]} />
        <meshBasicMaterial
          color={COLOR_CORE}
          transparent
          opacity={0.3}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* ═══ 底座光环（战术地板圈） ═══ */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.3, 0]}>
        <ringGeometry args={[1.2, 1.5, 64]} />
        <meshBasicMaterial
          color={COLOR_CORE}
          transparent
          opacity={0.25}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 内圈发光 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.3, 0]}>
        <ringGeometry args={[0.8, 0.9, 64]} />
        <meshBasicMaterial
          color={COLOR_SCAN}
          transparent
          opacity={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* ═══ 纵向扫描圈 ═══ */}
      <mesh ref={scanRingRef} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.3, 1.35, 64]} />
        <meshBasicMaterial
          color={COLOR_SCAN}
          transparent
          opacity={0.4}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
};
