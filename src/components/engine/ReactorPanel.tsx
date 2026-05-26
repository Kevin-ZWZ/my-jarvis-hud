'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

export type CameraStatus = 'initializing' | 'active' | 'denied';

export interface JarvisSettings {
  cameraEnabled: boolean;
  gestureEnabled: boolean;
  scanlinesEnabled: boolean;
  bloomIntensity: number; // 0..2
}

export const DEFAULT_SETTINGS: JarvisSettings = {
  cameraEnabled: true,
  gestureEnabled: true,
  scanlinesEnabled: true,
  bloomIntensity: 2.2,
};

interface ReactorPanelProps {
  settings: JarvisSettings;
  onSettingsChange: (change: Partial<JarvisSettings>) => void;
  cameraStatus: CameraStatus;
  gestureActive: boolean;
}

// ────────────────────────────────────────────────────
// Animating reactor metrics
// ────────────────────────────────────────────────────

interface ReactorMetrics {
  coreTemp: number;
  powerOutput: number;
  systemLoad: number;
  coreStability: number;
}

function useReactorMetrics(gestureActive: boolean): ReactorMetrics {
  const [metrics, setMetrics] = useState<ReactorMetrics>({
    coreTemp: 72.4,
    powerOutput: 3.8,
    systemLoad: 42,
    coreStability: 97.3,
  });

  useEffect(() => {
    const update = () => {
      setMetrics((prev) => {
        const targetTemp = gestureActive ? 88 + Math.random() * 6 : 71 + Math.random() * 3;
        const targetPower = gestureActive ? 5.2 + Math.random() * 0.8 : 3.5 + Math.random() * 0.5;
        const targetLoad = gestureActive ? 65 + Math.random() * 10 : 40 + Math.random() * 5;
        const targetStab = gestureActive ? 88 + Math.random() * 4 : 96 + Math.random() * 2;

        return {
          coreTemp: prev.coreTemp + (targetTemp - prev.coreTemp) * 0.05,
          powerOutput: prev.powerOutput + (targetPower - prev.powerOutput) * 0.05,
          systemLoad: prev.systemLoad + (targetLoad - prev.systemLoad) * 0.05,
          coreStability: prev.coreStability + (targetStab - prev.coreStability) * 0.05,
        };
      });
    };
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [gestureActive]);

  return metrics;
}

// ────────────────────────────────────────────────────
// Arc Reactor SVG Core
// ────────────────────────────────────────────────────

function ArcReactorCore({ gestureActive, metrics }: { gestureActive: boolean; metrics: ReactorMetrics }) {
  const size = 120;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 54;
  const innerR = 42;
  const coreR = 20;

  const tempRatio = (metrics.coreTemp - 70) / 40; // 70..110 mapped to 0..1
  const loadRatio = metrics.systemLoad / 100;
  const stabRatio = metrics.coreStability / 100;

  // Dynamic glow color: cool blue at rest, white-hot under load
  const hue = gestureActive ? 200 - loadRatio * 40 : 195;
  const sat = gestureActive ? 100 - loadRatio * 30 : 90;
  const light = gestureActive ? 60 + loadRatio * 20 : 50;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <defs>
        {/* Core glow gradient */}
        <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={`hsl(${hue}, ${sat}%, ${light + 30}%)`} stopOpacity="1" />
          <stop offset="40%" stopColor={`hsl(${hue}, ${sat}%, ${light}%)`} stopOpacity="0.8" />
          <stop offset="100%" stopColor={`hsl(${hue}, ${sat}%, ${light - 20}%)`} stopOpacity="0" />
        </radialGradient>

        {/* Outer ring glow */}
        <radialGradient id="ringGlow" cx="50%" cy="50%" r="50%">
          <stop offset="70%" stopColor={`hsl(${hue}, ${sat}%, ${light}%)`} stopOpacity="0" />
          <stop offset="85%" stopColor={`hsl(${hue}, 100%, 60%)`} stopOpacity="0.15" />
          <stop offset="95%" stopColor={`hsl(${hue}, 100%, 50%)`} stopOpacity="0.05" />
          <stop offset="100%" stopColor="transparent" stopOpacity="0" />
        </radialGradient>

        {/* Bloom filter */}
        <filter id="coreBloom">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Outer glow aura */}
      <circle cx={cx} cy={cy} r={outerR + 10} fill="url(#ringGlow)">
        <animate attributeName="r" values={`${outerR + 8};${outerR + 14};${outerR + 8}`} dur="3s" repeatCount="indefinite" />
      </circle>

      {/* Outer ring — dashed rotating */}
      <circle
        cx={cx}
        cy={cy}
        r={outerR}
        fill="none"
        stroke={`hsl(${hue}, ${sat}%, ${light + 10}%)`}
        strokeWidth="1.5"
        strokeDasharray="4 6"
        opacity={0.7}
      >
        <animateTransform attributeName="transform" type="rotate" from={`0 ${cx} ${cy}`} to={`360 ${cx} ${cy}`} dur="8s" repeatCount="indefinite" />
      </circle>

      {/* Middle ring — solid rotating opposite direction */}
      <circle
        cx={cx}
        cy={cy}
        r={outerR - 8}
        fill="none"
        stroke={`hsl(${hue}, ${sat}%, ${light + 20}%)`}
        strokeWidth="2"
        opacity={0.5}
      >
        <animateTransform attributeName="transform" type="rotate" from={`360 ${cx} ${cy}`} to={`0 ${cx} ${cy}`} dur="12s" repeatCount="indefinite" />
      </circle>

      {/* Inner ring segments */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => (
        <line
          key={i}
          x1={cx + innerR * Math.cos((angle * Math.PI) / 180)}
          y1={cy + innerR * Math.sin((angle * Math.PI) / 180)}
          x2={cx + (innerR + 4) * Math.cos((angle * Math.PI) / 180)}
          y2={cy + (innerR + 4) * Math.sin((angle * Math.PI) / 180)}
          stroke={`hsl(${hue}, ${sat}%, ${light + 10}%)`}
          strokeWidth="2"
          opacity={0.6 + stabRatio * 0.4}
        >
          <animate attributeName="opacity" values={`${0.3 + i * 0.05};${0.8 + i * 0.05};${0.3 + i * 0.05}`} dur={`${1.5 + i * 0.3}s`} repeatCount="indefinite" />
        </line>
      ))}

      {/* Core glow */}
      <circle cx={cx} cy={cy} r={coreR + 8} fill="url(#coreGlow)" filter="url(#coreBloom)">
        <animate attributeName="r" values={`${coreR + 6};${coreR + 12};${coreR + 6}`} dur={`${2 - loadRatio * 0.5}s`} repeatCount="indefinite" />
      </circle>

      {/* Core center */}
      <circle cx={cx} cy={cy} r={coreR} fill={`hsl(${hue}, 100%, ${light + 15}%)`} opacity={0.9}>
        <animate attributeName="r" values={`${coreR - 1};${coreR + 1};${coreR - 1}`} dur={`${1.5 - tempRatio * 0.5}s`} repeatCount="indefinite" />
      </circle>

      {/* Center dot */}
      <circle cx={cx} cy={cy} r={3} fill="white" opacity={0.9}>
        <animate attributeName="opacity" values="0.6;1;0.6" dur="1s" repeatCount="indefinite" />
      </circle>
    </svg>
  );
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const ReactorPanel: React.FC<ReactorPanelProps> = ({
  settings,
  onSettingsChange,
  cameraStatus,
  gestureActive,
}) => {
  const [open, setOpen] = useState(false);
  const metrics = useReactorMetrics(gestureActive);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    // Delay to prevent immediate close from the same click that opened
    const timer = setTimeout(() => document.addEventListener('click', handleClick), 100);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClick);
    };
  }, [open]);

  return (
    <div ref={panelRef} className="absolute z-40 pointer-events-none" style={{ bottom: 20, right: 20 }}>
      {/* Toggle button — always visible */}
      <motion.button
        className="pointer-events-auto cursor-pointer relative"
        onClick={() => setOpen(!open)}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        <ArcReactorCore gestureActive={gestureActive} metrics={metrics} />

        {/* Tiny status dot */}
        <span
          className={`absolute -top-1 -right-1 w-3 h-3 rounded-full border border-black/50 ${
            gestureActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-500'
          }`}
        />
      </motion.button>

      {/* ── Expanded panel ────────────────────────── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="pointer-events-auto absolute bottom-[140px] right-0 w-[260px] font-mono text-[10px] tracking-wider rounded border border-cyan-500/20 bg-black/85 backdrop-blur-xl shadow-[0_0_30px_rgba(0,243,255,0.08)] overflow-hidden"
          >
            {/* ── Header ─────────────────────────── */}
            <div className="px-4 py-2.5 border-b border-cyan-500/15 flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-cyan-300 text-[11px] font-bold tracking-[0.2em]">
                ARC_REACTOR v1.0
              </span>
            </div>

            {/* ── Reactor Metrics ─────────────────── */}
            <div className="px-4 py-3 grid grid-cols-2 gap-2 border-b border-cyan-500/10">
              <Metric label="CORE_TEMP" value={`${metrics.coreTemp.toFixed(1)}°C`} color="text-orange-400" />
              <Metric label="POWER_OUT" value={`${metrics.powerOutput.toFixed(1)} GW`} color="text-cyan-400" />
              <Metric label="SYS_LOAD" value={`${Math.round(metrics.systemLoad)}%`} color={metrics.systemLoad > 70 ? 'text-orange-400' : 'text-emerald-400'} />
              <Metric label="STABILITY" value={`${metrics.coreStability.toFixed(1)}%`} color={metrics.coreStability < 92 ? 'text-orange-400' : 'text-cyan-400'} />
            </div>

            {/* ── Settings ────────────────────────── */}
            <div className="px-4 py-3 space-y-2.5">
              <p className="text-cyan-400/60 text-[9px] tracking-[0.2em] mb-2">SYSTEM_CONTROLS</p>

              <ToggleRow
                label="CAMERA FEED"
                value={settings.cameraEnabled}
                onChange={(v) => onSettingsChange({ cameraEnabled: v })}
                rightLabel={cameraStatus === 'active' ? 'LIVE' : cameraStatus === 'denied' ? 'DENIED' : 'INIT'}
                rightColor={cameraStatus === 'active' ? 'text-emerald-400' : 'text-red-400'}
              />

              <ToggleRow
                label="GESTURE TRACK"
                value={settings.gestureEnabled}
                onChange={(v) => onSettingsChange({ gestureEnabled: v })}
                rightLabel={gestureActive ? 'ACTIVE' : 'STANDBY'}
                rightColor={gestureActive ? 'text-emerald-400' : 'text-slate-500'}
              />

              <ToggleRow
                label="CRT SCANLINES"
                value={settings.scanlinesEnabled}
                onChange={(v) => onSettingsChange({ scanlinesEnabled: v })}
                rightLabel={settings.scanlinesEnabled ? 'ON' : 'OFF'}
              />

              {/* Bloom slider */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-400 text-[9px] tracking-[0.15em]">BLOOM</span>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 text-[8px]">{settings.bloomIntensity.toFixed(1)}x</span>
                  <input
                    type="range"
                    min="0"
                    max="3.5"
                    step="0.1"
                    value={settings.bloomIntensity}
                    onChange={(e) => onSettingsChange({ bloomIntensity: parseFloat(e.target.value) })}
                    className="w-20 h-1 appearance-none bg-cyan-500/20 rounded-full outline-none cursor-pointer
                      [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5
                      [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-cyan-400
                      [&::-webkit-slider-thumb]:shadow-[0_0_6px_rgba(0,243,255,0.6)]"
                  />
                </div>
              </div>
            </div>

            {/* ── Footer ─────────────────────────── */}
            <div className="px-4 py-2 border-t border-cyan-500/10 text-[8px] text-slate-600 text-center tracking-[0.15em]">
              JARVIS_OS REACTOR v1.0 // STANDBY
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ────────────────────────────────────────────────────
// Sub-components
// ────────────────────────────────────────────────────

function Metric({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-slate-500 text-[8px] tracking-[0.2em]">{label}</span>
      <span className={`${color} text-[11px] font-bold tabular-nums tracking-tight`}>{value}</span>
    </div>
  );
}

function ToggleRow({
  label,
  value,
  onChange,
  rightLabel,
  rightColor,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  rightLabel?: string;
  rightColor?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-400 text-[9px] tracking-[0.15em]">{label}</span>
      <div className="flex items-center gap-2">
        {rightLabel && (
          <span className={`${rightColor || 'text-slate-500'} text-[8px]`}>{rightLabel}</span>
        )}
        <button
          onClick={() => onChange(!value)}
          className={`relative w-7 h-3.5 rounded-full transition-all duration-300 ${
            value ? 'bg-cyan-500/40 shadow-[0_0_6px_rgba(0,243,255,0.3)]' : 'bg-slate-700/50'
          }`}
        >
          <span
            className={`absolute top-0.5 w-2.5 h-2.5 rounded-full transition-all duration-300 ${
              value
                ? 'left-[14px] bg-cyan-400 shadow-[0_0_4px_rgba(0,243,255,0.6)]'
                : 'left-[2px] bg-slate-500'
            }`}
          />
        </button>
      </div>
    </div>
  );
}
