import * as THREE from 'three';

// ────────────────────────────────────────────────────
// HologramShader — Cyber-blue 3D building scanline material
// ────────────────────────────────────────────────────
//
// Uniforms:
//   uTime            – elapsed seconds (animate scanlines)
//   uColor           – base hologram tint (default: cyber blue)
//   uScanlineSpeed   – vertical scanline scroll rate
//   uScanlineDensity – scanline frequency per world unit
//   uGlitchFactor    – 0..1 purple glitch blend amount
//
// Varyings (vertex → fragment):
//   vPositionW   – world-space vertex position
//   vNormalW     – world-space vertex normal
//   vViewPos     – view-space position (for fresnel)
// ────────────────────────────────────────────────────

const vertexShader = /* glsl */ `
  varying vec3 vPositionW;
  varying vec3 vNormalW;
  varying vec3 vViewPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vPositionW = worldPos.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vPositionW;
  varying vec3 vNormalW;
  varying vec3 vViewPos;

  uniform float uTime;
  uniform vec3 uColor;
  uniform float uScanlineSpeed;
  uniform float uScanlineDensity;
  uniform float uGlitchFactor;

  void main() {
    // 1. Base holographic cyber-blue
    vec3 baseColor = uColor;

    // 2. Dynamic vertical scanlines
    float speed = uScanlineSpeed + uGlitchFactor * 6.0;
    float scanline = sin(vPositionW.y * uScanlineDensity - uTime * speed);
    scanline = smoothstep(0.95, 1.0, scanline) * 0.4;

    // 3. Fresnel edge glow (bright rim when surface edges toward camera)
    vec3 viewDir = normalize(vViewPos);
    float edgeGlow = 1.0 - max(dot(normalize(vNormalW), vec3(0.0, 0.0, 1.0)), 0.0);
    edgeGlow = pow(edgeGlow, 3.0) * 0.6;

    // 4. Compose final color
    vec3 finalColor = baseColor + vec3(scanline) + vec3(edgeGlow);

    // 5. Semi-transparent holographic alpha (0.3 – 0.8 range)
    float alpha = 0.3 + scanline + edgeGlow;
    alpha = clamp(alpha, 0.3, 0.8);

    // 6. Glitch pulse — purple drift on certain scan rows
    float glitchPulse = sin(vPositionW.y * 20.0 + uTime * 8.0) * 0.5 + 0.5;
    finalColor = mix(finalColor, vec3(0.6, 0.0, 1.0), glitchPulse * uGlitchFactor * 0.15);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

// ────────────────────────────────────────────────────
// Factory
// ────────────────────────────────────────────────────

export interface HologramShaderUniforms {
  uTime: number;
  uColor: THREE.Color;
  uScanlineSpeed: number;
  uScanlineDensity: number;
  uGlitchFactor: number;
}

const defaultUniforms: HologramShaderUniforms = {
  uTime: 0,
  uColor: new THREE.Color(0.0, 0.6, 1.0),
  uScanlineSpeed: 3.0,
  uScanlineDensity: 0.1,
  uGlitchFactor: 0,
};

/**
 * Create a ready-to-use THREE.ShaderMaterial for holographic 3D buildings.
 * Uses AdditiveBlending for the neon-over-dark-map look.
 */
export function createHologramMaterial(
  overrides?: Partial<HologramShaderUniforms>,
): THREE.ShaderMaterial {
  const uniforms = { ...defaultUniforms, ...overrides };

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: uniforms.uTime },
      uColor: { value: uniforms.uColor },
      uScanlineSpeed: { value: uniforms.uScanlineSpeed },
      uScanlineDensity: { value: uniforms.uScanlineDensity },
      uGlitchFactor: { value: uniforms.uGlitchFactor },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
