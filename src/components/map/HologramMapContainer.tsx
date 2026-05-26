'use client';

import React, { useRef, useEffect, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { HologramBuildingLayer } from './HologramBuildingLayer';

interface MapState {
  mapTarget: {
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  };
}

interface HologramMapContainerProps {
  visible: boolean;
  zoomStateRef?: React.MutableRefObject<MapState | null>;
}

export const HologramMapContainer: React.FC<HologramMapContainerProps> = ({
  visible,
  zoomStateRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const layerRef = useRef<HologramBuildingLayer | null>(null);
  const [ready, setReady] = useState(false);
  const initRef = useRef(false);
  const resizeObs = useRef<ResizeObserver | null>(null);
  const lastSyncZoom = useRef<number>(0);
  const lastSyncCenter = useRef<[number, number]>([114.3055, 30.5928]);
  const rafRef = useRef<number>(0);

  // ── Map init / destroy ──────────────────────────
  useEffect(() => {
    if (!containerRef.current || initRef.current) return;
    initRef.current = true;

    const container = containerRef.current;

    container.style.position = 'absolute';
    container.style.top = '0';
    container.style.left = '0';
    container.style.width = '100%';
    container.style.height = '100%';

    const map = new maplibregl.Map({
      container,
      style: '/styles/map-dark-style.json',
      center: [114.3055, 30.5928],   // Wuhan (inland — buildings in all directions)
      zoom: 15.5,
      pitch: 50,
      bearing: 15,
      attributionControl: false,
      fadeDuration: 0,
    });

    map.dragRotate.enable();
    map.touchZoomRotate.enable();

    map.on('load', () => {
      const buildingLayer = new HologramBuildingLayer();
      map.addLayer(buildingLayer);
      layerRef.current = buildingLayer;
      setReady(true);
    });

    resizeObs.current = new ResizeObserver(() => {
      if (!container || !mapRef.current) return;
      mapRef.current.resize();
    });
    resizeObs.current.observe(container);

    mapRef.current = map;

    return () => {
      resizeObs.current?.disconnect();
      resizeObs.current = null;

      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }

      if (layerRef.current) {
        try { map.removeLayer('hologram-buildings'); } catch {}
        layerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      initRef.current = false;
      setReady(false);
    };
  }, []);

  // ── Camera sync via rAF (reads ref without re-renders) ──
  useEffect(() => {
    if (!visible || !zoomStateRef) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      return;
    }

    const sync = () => {
      rafRef.current = requestAnimationFrame(sync);

      const map = mapRef.current;
      const zs = zoomStateRef.current;
      if (!map || !zs || !map.isStyleLoaded()) return;

      const mt = zs.mapTarget;
      const zoomChanged = Math.abs(lastSyncZoom.current - mt.zoom) >= 0.05;
      const centerChanged =
        Math.abs(lastSyncCenter.current[0] - mt.center[0]) > 0.00001 ||
        Math.abs(lastSyncCenter.current[1] - mt.center[1]) > 0.00001;
      if (!zoomChanged && !centerChanged) return;

      lastSyncZoom.current = mt.zoom;
      lastSyncCenter.current = [mt.center[0], mt.center[1]];

      map.jumpTo({
        center: mt.center,
        zoom: mt.zoom,
        pitch: mt.pitch,
        bearing: mt.bearing,
      });
    };

    rafRef.current = requestAnimationFrame(sync);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [visible, zoomStateRef]);

  // ── Show / hide ────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (visible) {
      container.style.display = 'block';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          mapRef.current?.resize();
        });
      });
    } else {
      container.style.display = 'none';
    }
  }, [visible]);

  return (
    <div ref={containerRef}>
      {!ready && visible && (
        <div className="fixed inset-0 flex items-center justify-center z-20 pointer-events-none">
          <p className="font-mono text-[10px] text-cyan-400/60 tracking-[0.3em] animate-pulse">
            INITIALIZING_HOLOGRAPHIC_MATRIX...
          </p>
        </div>
      )}
    </div>
  );
};
