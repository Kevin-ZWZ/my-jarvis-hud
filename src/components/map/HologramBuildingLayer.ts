import * as THREE from 'three';
import type { CustomLayerInterface, CustomRenderMethodInput, Map } from 'maplibre-gl';

// ────────────────────────────────────────────────────
// Mercator utilities
// ────────────────────────────────────────────────────
const EARTH_CIRCUMFERENCE = 40075016.686;
const MAX_LAT = 85.051129;

function lonToMercatorMeters(lon: number): number {
  return (lon / 180) * (EARTH_CIRCUMFERENCE / 2);
}

function latToMercatorMeters(lat: number): number {
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const y = Math.log(Math.tan((90 + clamped) * Math.PI / 360)) / Math.PI;
  return y * (EARTH_CIRCUMFERENCE / 2);
}

// ────────────────────────────────────────────────────
// Seeded PRNG
// ────────────────────────────────────────────────────
function mulberry32(a: number): () => number {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ────────────────────────────────────────────────────
// Building spec
// ────────────────────────────────────────────────────
interface BuildingSpec {
  centerLon: number;
  centerLat: number;
  width: number;
  depth: number;
  height: number;
}

function generateBuildingsForBounds(
  west: number, east: number, south: number, north: number,
  zoom: number,
): BuildingSpec[] {
  const rng = mulberry32(
    Math.floor(west * 1000) ^ Math.floor(south * 5000) ^ Math.floor(zoom * 7),
  );

  const lonSpan = east - west;
  const latSpan = north - south;
  const gridRes = Math.max(6, Math.min(Math.floor(zoom * 1.8), 30));
  const buildings: BuildingSpec[] = [];

  const avgLat = (north + south) / 2;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);
  const metersPerLonDeg = 111320 * cosLat;
  const metersPerLatDeg = 111320;

  for (let row = 0; row < gridRes; row++) {
    for (let col = 0; col < gridRes; col++) {
      if (rng() < 0.38) continue;

      const lonBase = west + (col / gridRes) * lonSpan;
      const latBase = south + (row / gridRes) * latSpan;

      const jitterLon = (rng() - 0.5) * (lonSpan / gridRes) * 1.2;
      const jitterLat = (rng() - 0.5) * (latSpan / gridRes) * 1.2;
      const centerLon = lonBase + jitterLon;
      const centerLat = latBase + jitterLat;

      const cellWidthM = (lonSpan / gridRes) * metersPerLonDeg;
      const cellHeightM = (latSpan / gridRes) * metersPerLatDeg;
      const maxFootprint = Math.min(cellWidthM, cellHeightM) * 0.8;

      const width = Math.max(8, rng() * maxFootprint);
      const depth = Math.max(8, rng() * maxFootprint);

      const distFromCenter = Math.hypot(
        (centerLon - (west + east) / 2) / lonSpan,
        (centerLat - (south + north) / 2) / latSpan,
      );
      const centerBias = 1 - distFromCenter * 0.5;
      const height = Math.max(15, rng() * rng() * 350 * centerBias);

      buildings.push({ centerLon, centerLat, width, depth, height });
    }
  }

  return buildings;
}

// ────────────────────────────────────────────────────
// Holographic building shader (raw THREE.ShaderMaterial)
// ────────────────────────────────────────────────────
function createBuildingShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGlitchFactor: { value: 0 },
      uScanlineSpeed: { value: 3.0 },
      uScanlineDensity: { value: 0.1 },
    },
    vertexShader: /* glsl */ `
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
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vPositionW;
      varying vec3 vNormalW;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uGlitchFactor;
      uniform float uScanlineSpeed;
      uniform float uScanlineDensity;

      void main() {
        vec3 baseColor = vec3(0.0, 0.6, 1.0);

        // scanlines
        float speed = uScanlineSpeed + uGlitchFactor * 6.0;
        float scanline = sin(vPositionW.y * uScanlineDensity - uTime * speed);
        scanline = smoothstep(0.95, 1.0, scanline) * 0.4;

        // fresnel edge glow
        vec3 viewDir = normalize(vViewPos);
        float edgeGlow = 1.0 - max(dot(normalize(vNormalW), vec3(0.0, 0.0, 1.0)), 0.0);
        edgeGlow = pow(edgeGlow, 3.0) * 0.6;

        vec3 finalColor = baseColor + vec3(scanline) + vec3(edgeGlow);
        float alpha = 0.3 + scanline + edgeGlow;

        // glitch pulse
        float glitchPulse = sin(vPositionW.y * 20.0 + uTime * 8.0) * 0.5 + 0.5;
        finalColor = mix(finalColor, vec3(0.6, 0.0, 1.0), glitchPulse * uGlitchFactor * 0.15);

        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ────────────────────────────────────────────────────
// HologramBuildingLayer
// ────────────────────────────────────────────────────
export class HologramBuildingLayer implements CustomLayerInterface {
  id = 'hologram-buildings';
  type = 'custom' as const;
  renderingMode = '3d' as const;

  private map: Map | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private buildingMaterial: THREE.ShaderMaterial | null = null;
  private buildingMeshes: THREE.Mesh[] = [];
  private clock = new THREE.Clock();
  private lastBounds: { w: number; e: number; s: number; n: number; z: number } | null = null;

  // ── MapLibre CustomLayerInterface ─────────────────

  onAdd(map: Map, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.map = map;

    // Shared renderer on the map's WebGL context
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas() as HTMLCanvasElement,
      context: gl,
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
    });
    this.renderer.setSize(map.getCanvas().width, map.getCanvas().height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Scene
    this.scene = new THREE.Scene();

    // Camera — will be synced from MapLibre matrix each frame
    this.camera = new THREE.PerspectiveCamera();

    // Material
    this.buildingMaterial = createBuildingShaderMaterial();

    // Generate buildings
    this.regenerateBuildings();

    // Events
    map.on('resize', this.handleResize);
    map.on('moveend', this.handleMoveEnd);
    map.on('zoomend', this.handleMoveEnd);

    this.scene = new THREE.Scene();
  }

  render(_gl: WebGLRenderingContext, options: CustomRenderMethodInput): void {
    if (!this.renderer || !this.camera || !this.scene || !this.buildingMaterial) return;

    // 1. Sync camera from MapLibre projection matrix
    this.syncCamera(Array.from(options.projectionMatrix));

    // 2. Update time uniform
    this.buildingMaterial.uniforms.uTime.value = this.clock.getElapsedTime();

    // 3. Render buildings on top of the map
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    this.renderer.state.reset();
  }

  onRemove(_map: Map, _gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.disposeResources();
    _map.off('resize', this.handleResize);
    _map.off('moveend', this.handleMoveEnd);
    _map.off('zoomend', this.handleMoveEnd);
  }

  // ── Camera ────────────────────────────────────────

  private syncCamera(matrix: number[]): void {
    if (!this.camera) return;

    // MapLibre provides a column-major VP matrix: [mercatorX, mercatorY, elev, 1] → clip
    // Three.js coordinate system within that mercator space:
    //   X = mercatorX (east), Y = elevation (up), Z = -mercatorY (south)
    //
    // The raw matrix maps [merX, merY, elev, 1] → clip
    // We need: [merX, elev, -merY, 1] → clip

    const raw = new THREE.Matrix4();
    raw.fromArray(matrix);

    // Build basis-change from Three.js mercator coords → MapLibre mercator coords
    // MapLibre col = [merX, merY, elev, 1]
    // Three.js  col = [merX, elev, -merY, 1]
    // So: MapLibre = swapYZ * Three.js
    // where swapYZ maps Y→Z and Z→-Y
    //
    // raw * swapYZ * [merX, elev, -merY, 1]^T = clip
    // So projectionMatrix = raw * swapYZ

    const swapYZ = new THREE.Matrix4().set(
       1,  0,  0, 0,
       0,  0, -1, 0,  // MapLibre merY ← Three.js -Z
       0,  1,  0, 0,  // MapLibre elev ← Three.js Y
       0,  0,  0, 1,
    );

    const proj = raw.clone().multiply(swapYZ);

    // Invert Y for Three.js NDC (Three.js has Y-up in NDC, WebGL has Y-down)
    proj.scale(new THREE.Vector3(1, -1, 1));

    this.camera.projectionMatrix.copy(proj);
    this.camera.projectionMatrixInverse.copy(proj).invert();
    this.camera.matrixAutoUpdate = false;
    this.camera.matrix.identity();
    this.camera.matrixWorld.identity();
  }

  // ── Buildings ─────────────────────────────────────

  private regenerateBuildings(): void {
    if (!this.map || !this.scene) return;

    this.disposeMeshes();

    const bounds = this.map.getBounds();
    const w = bounds.getWest();
    const e = bounds.getEast();
    const s = bounds.getSouth();
    const n = bounds.getNorth();
    const z = this.map.getZoom();

    if (z < 10) return;

    this.lastBounds = { w, e, s, n, z };

    const specs = generateBuildingsForBounds(w, e, s, n, z);

    for (const spec of specs) {
      const mesh = this.createBuildingMesh(spec);
      this.scene!.add(mesh);
      this.buildingMeshes.push(mesh);
    }
  }

  private createBuildingMesh(spec: BuildingSpec): THREE.Mesh {
    const mx = lonToMercatorMeters(spec.centerLon);
    const my = latToMercatorMeters(spec.centerLat);

    const geo = new THREE.BoxGeometry(spec.width, spec.height, spec.depth, 1, 1, 1);
    geo.translate(0, spec.height / 2, 0);

    const mesh = new THREE.Mesh(geo, this.buildingMaterial!);
    mesh.position.set(mx, 0, -my);

    return mesh;
  }

  // ── Cleanup ───────────────────────────────────────

  private disposeMeshes(): void {
    for (const m of this.buildingMeshes) {
      m.geometry.dispose();
    }
    this.buildingMeshes.length = 0;

    if (this.scene) {
      // Keep only non-mesh children (none expected, but be safe)
      const toRemove = this.scene.children.filter(c => c instanceof THREE.Mesh);
      for (const c of toRemove) this.scene.remove(c);
    }
  }

  private disposeResources(): void {
    this.disposeMeshes();
    this.buildingMaterial?.dispose();
    this.buildingMaterial = null;
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }

  // ── Events ────────────────────────────────────────

  private handleResize = (): void => {
    if (!this.map || !this.renderer) return;
    const w = this.map.getCanvas().width;
    const h = this.map.getCanvas().height;
    this.renderer.setSize(w, h);
  };

  private handleMoveEnd = (): void => {
    if (!this.map) return;
    const b = this.map.getBounds();
    const z = this.map.getZoom();
    const lb = this.lastBounds;

    if (lb && lb.z === z &&
        Math.abs(b.getWest() - lb.w) < 0.003 &&
        Math.abs(b.getEast() - lb.e) < 0.003 &&
        Math.abs(b.getSouth() - lb.s) < 0.003 &&
        Math.abs(b.getNorth() - lb.n) < 0.003) {
      return;
    }

    this.regenerateBuildings();
  };
}
