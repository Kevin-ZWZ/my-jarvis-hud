import { shaderMaterial } from '@react-three/drei';
import * as THREE from 'three';

export const HologramShaderMaterial = shaderMaterial(
  {
    uTime: 0,
    uAmbientColor: new THREE.Color('#00f3ff'),  // 钛冷蓝
    uGlitchColor: new THREE.Color('#9d00ff'),   // 故障紫
    uGlitchFactor: 0.0,                         // 故障/手势激活触发系数 (0.0 - 1.0)
    uScanlineDensity: 220.0,                    // 赛博密集扫描线
    uScanlineSpeed: 6.0,
  },
  // Vertex Shader：赛博全息微抖动 + 低频有机断层偏移
  `
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    varying vec2 vUv;
    uniform float uTime;
    uniform float uGlitchFactor;

    float hash(float n) { return fract(sin(n) * 43758.5453123); }

    void main() {
      vUv = uv;
      vNormal = normalize(normalMatrix * normal);
      vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
      vViewPosition = -modelViewPosition.xyz;

      vec3 pos = position;

      // 基底微抖动：恒定的全息呼吸感（不依赖故障因子）
      pos.x += sin(pos.y * 30.0 + uTime * 3.0) * 0.003;

      // 故障抖动：仅在 uGlitchFactor > 0.3 时触发，低频缓慢断层
      if (uGlitchFactor > 0.3) {
        float band = floor(pos.y * 6.0);
        float glitch = hash(band + floor(uTime * 2.5));
        if (glitch > 0.88) {
          pos.x += sin(uTime * 6.0 + band) * 0.03 * uGlitchFactor;
        }
      }

      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  // Fragment Shader：赛博网格 + 扫描线 + 电离菲涅尔边缘
  `
    varying vec3 vNormal;
    varying vec3 vViewPosition;
    varying vec2 vUv;

    uniform float uTime;
    uniform vec3 uAmbientColor;
    uniform vec3 uGlitchColor;
    uniform float uGlitchFactor;
    uniform float uScanlineDensity;
    uniform float uScanlineSpeed;

    float cyberpunkGrid(vec2 uv) {
      vec2 grid = fract(uv * 60.0);
      return step(0.93, grid.x) * step(0.93, grid.y);
    }

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDir = normalize(vViewPosition);

      // 1. 扫描线
      float scanline = sin(vUv.y * uScanlineDensity - uTime * uScanlineSpeed) * 0.5 + 0.5;
      scanline = pow(scanline, 2.5);

      // 2. 菲涅尔边缘光
      float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 2.5);

      // 3. 色彩混合
      vec3 finalColor = mix(uAmbientColor, uGlitchColor, uGlitchFactor);

      // 4. 赛博网格
      float grid = cyberpunkGrid(vUv);

      // 5. 透明度合成
      float alpha = fresnel * 0.7 + scanline * 0.22 + grid * 0.12 + 0.04;
      if (alpha < 0.04) discard;

      // 6. 发光叠加
      vec3 emission = finalColor * (fresnel * 1.6 + scanline * 0.5 + grid * 0.4 + 0.15);
      gl_FragColor = vec4(emission, alpha);
    }
  `
);
