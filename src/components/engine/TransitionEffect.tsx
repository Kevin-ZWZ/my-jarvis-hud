'use client';

import React, { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// ────────────────────────────────────────────────────
// Particle storm shader material
// ────────────────────────────────────────────────────
const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform float uProgress;
  uniform float uTime;
  uniform vec2 uResolution;

  // Hash function for pseudo-randomness
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  // 2D rotation
  mat2 rot2(float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    vec2 uv = vUv;
    vec2 center = vec2(0.5);
    vec2 dir = uv - center;
    float dist = length(dir);
    float angle = atan(dir.y, dir.x);

    // Particle density follows a gaussian curve centered at uProgress = 0.5
    float peak = exp(-pow((uProgress - 0.5) * 6.0, 2.0));

    // Generate multiple particle layers at different angles/speeds
    float particles = 0.0;
    float glow = 0.0;

    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float seed = fi * 0.618034;

      // Each layer has different angular offset and speed
      float layerAngle = angle + seed * 6.28318 + uTime * (0.3 + fi * 0.15);
      float particleDist = fract(dist * (8.0 + fi * 3.0) + seed * 10.0 + uProgress * (2.0 + fi * 0.5));

      // Particles appear as bright dots along radial lines
      float particle = smoothstep(0.98, 0.99, particleDist) * smoothstep(0.0, 0.02, particleDist);
      particle *= smoothstep(0.0, 0.3, uProgress) * smoothstep(1.0, 0.7, uProgress);

      // Vary brightness per layer
      float brightness = 0.5 + hash(vec2(fi, floor(uTime * 3.0))) * 0.5;
      particles += particle * brightness;

      // Glow lines radiating from center
      float linePattern = abs(sin(layerAngle * (4.0 + fi * 3.0))) * 0.3;
      linePattern = smoothstep(0.95, 1.0, linePattern);
      linePattern *= exp(-dist * (2.0 + fi * 0.4)) * 0.3;
      glow += linePattern;
    }

    // Center flash at peak
    float flash = exp(-dist * 10.0) * peak * 2.0;

    // Combine
    float alpha = (particles * 0.8 + glow * 0.4 + flash) * peak;

    // Color: cyan base, white at peak
    vec3 cyan = vec3(0.0, 0.95, 1.0);
    vec3 white = vec3(1.0);
    vec3 color = mix(cyan, white, flash * 0.5 + peak * 0.3);

    gl_FragColor = vec4(color, alpha);
  }
`;

function TransitionQuad({ progress }: { progress: number }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uProgress: { value: progress },
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    }),
    [],
  );

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.uniforms.uProgress.value = progress;
      matRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    }
  });

  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────
interface TransitionEffectProps {
  progress: number;
  active: boolean;
}

export const TransitionEffect: React.FC<TransitionEffectProps> = ({ progress, active }) => {
  if (!active) return null;

  return (
    <div className="absolute inset-0 z-30 pointer-events-none">
      <Canvas
        orthographic
        camera={{ position: [0, 0, 1], near: 0.1, far: 10 }}
        gl={{ alpha: true, premultipliedAlpha: true }}
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
      >
        <TransitionQuad progress={progress} />
      </Canvas>

      {/* Additional CSS scanline overlay during transition */}
      <div
        className="absolute inset-0"
        style={{
          background: `repeating-linear-gradient(
            0deg,
            transparent,
            transparent 2px,
            rgba(0, 243, 255, ${0.03 * (1 - Math.abs(progress - 0.5) * 2)}) 2px,
            rgba(0, 243, 255, ${0.03 * (1 - Math.abs(progress - 0.5) * 2)}) 4px
          )`,
          opacity: 1 - Math.abs(progress - 0.5) * 2,
        }}
      />
    </div>
  );
};
