'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { CameraStatus } from './ReactorPanel';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

interface HUDOverlayProps {
  timestamp: string;
  cameraStatus: CameraStatus;
  handDetected: boolean;
  zoom: number;
  engine: string;
  calibrated: boolean;
  calibrating: boolean;
}

// ────────────────────────────────────────────────────
// Animated data values
// ────────────────────────────────────────────────────

function useAnimatedValue(base: number, variance: number, interval: number): number {
  const [val, setVal] = useState(base);
  useEffect(() => {
    const tick = () => setVal(base + (Math.random() - 0.5) * variance);
    const id = setInterval(tick, interval);
    return () => clearInterval(id);
  }, [base, variance, interval]);
  return val;
}

// ────────────────────────────────────────────────────
// Sub-components
// ────────────────────────────────────────────────────

/** Glass-morphism panel with animated corner brackets */
function GlassPanel({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
      className={`relative bg-cyan-950/5 backdrop-blur-sm border border-cyan-500/10 ${className}`}
    >
      {/* Corner brackets — top-left */}
      <div className="absolute -top-[1px] -left-[1px] w-3 h-3 border-t border-l border-cyan-400/40" />
      <div className="absolute -top-[1px] -right-[1px] w-3 h-3 border-t border-r border-cyan-400/40" />
      <div className="absolute -bottom-[1px] -left-[1px] w-3 h-3 border-b border-l border-cyan-400/40" />
      <div className="absolute -bottom-[1px] -right-[1px] w-3 h-3 border-b border-r border-cyan-400/40" />
      {children}
    </motion.div>
  );
}

/** Pulsing data label */
function DataRow({ label, value, unit, color = 'text-cyan-300' }: { label: string; value: string | number; unit?: string; color?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-slate-500 text-[8px] tracking-[0.15em] font-mono truncate">{label}</span>
      <span className={`${color} text-[9px] font-mono tabular-nums tracking-tight text-right`}>
        {value}{unit && <span className="text-slate-600 text-[7px] ml-0.5">{unit}</span>}
      </span>
    </div>
  );
}

/** Mini circular radar sweep */
function MiniRadar({ active }: { active: boolean }) {
  return (
    <div className="relative w-12 h-12">
      <svg viewBox="0 0 48 48" className="w-full h-full">
        {/* Rings */}
        <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(0, 243, 255, 0.06)" strokeWidth="0.5" />
        <circle cx="24" cy="24" r="13" fill="none" stroke="rgba(0, 243, 255, 0.04)" strokeWidth="0.5" />
        <circle cx="24" cy="24" r="6" fill="none" stroke="rgba(0, 243, 255, 0.04)" strokeWidth="0.5" />
        {/* Crosshairs */}
        <line x1="4" y1="24" x2="44" y2="24" stroke="rgba(0, 243, 255, 0.06)" strokeWidth="0.3" />
        <line x1="24" y1="4" x2="24" y2="44" stroke="rgba(0, 243, 255, 0.06)" strokeWidth="0.3" />
        {/* Sweep wedge */}
        {active && (
          <motion.path
            d="M24,24 L44,24 A20,20 0 0,1 24,44 Z"
            fill="url(#sweepGrad)"
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 2.5, repeat: Infinity, ease: 'linear' }}
            style={{ transformOrigin: '24px 24px' }}
          />
        )}
        <defs>
          <radialGradient id="sweepGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(0, 243, 255, 0.15)" />
            <stop offset="100%" stopColor="rgba(0, 243, 255, 0)" />
          </radialGradient>
        </defs>
        {/* Center dot */}
        <circle cx="24" cy="24" r="1.5" fill="rgba(0, 243, 255, 0.6)">
          <animate attributeName="opacity" values="0.4;0.8;0.4" dur="1.5s" repeatCount="indefinite" />
        </circle>
      </svg>
    </div>
  );
}

/** Data streaming line (scrolling text) */
function DataStream({ lines, speed = 3000 }: { lines: string[]; speed?: number }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setIdx((i) => (i + 1) % lines.length), speed);
    return () => clearInterval(id);
  }, [lines.length, speed]);
  return (
    <motion.p
      key={idx}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="text-cyan-400/50 text-[7px] font-mono tracking-[0.1em]"
    >
      &gt; {lines[idx]}
    </motion.p>
  );
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const HUDOverlay: React.FC<HUDOverlayProps> = ({
  timestamp,
  cameraStatus,
  handDetected,
  zoom,
  engine,
  calibrated,
  calibrating,
}) => {
  // Fix hydration mismatch: random values only generated on client
  const [coherence, setCoherence] = useState(95);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    setCoherence(94 + Math.round(Math.random() * 2));
  }, []);

  // Animated environmental data
  const ambientLux = useAnimatedValue(342, 20, 800);
  const thermalSig = useAnimatedValue(0.003, 0.0005, 1200);
  const acoustic = useAnimatedValue(-42, 3, 1000);
  const magnetic = useAnimatedValue(48.2, 1.5, 900);
  const bandwidth = useAnimatedValue(2.4, 0.3, 700);

  const streamLines = [
    'QUANTUM CORE STABLE // 99.87%',
    'HOLOGRAPHIC MATRIX CALIBRATED',
    'GESTURE BUFFER SYNCED // 0x7F3A',
    'NEURAL INTERFACE OFFLINE // SAFE',
    'SATELLITE LINK ESTABLISHED',
    'POWER DISTRIBUTION NOMINAL',
  ];

  return (
    <div className="absolute inset-0 z-30 pointer-events-none font-mono">
      {/* ═══ TOP BAR — Glass panel ═══ */}
      <GlassPanel delay={0} className="mx-6 mt-4 px-4 py-2.5 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <span className="text-cyan-400 text-[10px] font-bold tracking-[0.25em]">
            JARVIS_OS v3.7
          </span>
          <span className="w-px h-3 bg-slate-700/50" />
          <span className="text-slate-500 text-[9px]">
            LATENCY{' '}
            <span className="text-emerald-400">&lt;4ms</span>
          </span>
          <span className="text-slate-500 text-[9px]">
            COHERENCE{' '}
            <span className="text-cyan-400">{coherence}%</span>
          </span>
          <span className="w-px h-3 bg-slate-700/50" />
          <span className="text-slate-500 text-[9px]">
            {engine}{' '}
            <span className={`${engine === 'MICRO' ? 'text-cyan-400' : 'text-emerald-400'}`}>
              ZOOM_{zoom.toFixed(1)}
            </span>
          </span>
          {/* Animated scanning status */}
          <span className="text-slate-600 text-[8px] flex items-center gap-1.5">
            <span className="w-1 h-1 bg-emerald-400/60 animate-pulse rounded-full" />
            QUANTUM_LINK // ACTIVE
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-slate-500 text-[9px] tabular-nums">{timestamp}</span>
          <span className="w-px h-3 bg-slate-700/50" />
          <span className={`flex items-center gap-1.5 text-[9px] ${
            cameraStatus === 'active' ? 'text-emerald-400' : cameraStatus === 'denied' ? 'text-red-400' : 'text-amber-400'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${
              cameraStatus === 'active' ? 'bg-emerald-400 animate-pulse' : cameraStatus === 'denied' ? 'bg-red-400' : 'bg-amber-400 animate-ping'
            }`} />
            CAM_{cameraStatus.toUpperCase()}
          </span>
        </div>
      </GlassPanel>

      {/* ═══ MID SECTION ═══ */}
      <div className="flex-1 flex px-6 pt-4 gap-3" style={{ height: 'calc(100% - 160px)' }}>
        {/* ── Left column: Environment + Voice ── */}
        <div className="flex flex-col gap-2">
        <GlassPanel delay={0.15} className="p-3.5 w-[200px]">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/60 animate-pulse" />
            <p className="text-cyan-400/70 text-[8px] tracking-[0.2em] font-bold">
              ENVIRONMENTAL_ANALYSIS
            </p>
          </div>
          <div className="space-y-1.5">
            <DataRow label="AMBIENT_LUX" value={ambientLux.toFixed(0)} unit="lx" />
            <DataRow label="THERMAL_SIG" value={thermalSig.toFixed(4)} unit="K/s" color="text-orange-300/80" />
            <DataRow label="ACOUSTIC" value={acoustic.toFixed(1)} unit="dB" />
            <DataRow label="MAGNETIC" value={magnetic.toFixed(1)} unit="μT" />
            <DataRow label="BANDWIDTH" value={bandwidth.toFixed(1)} unit="Gbps" />
          </div>

          {/* Data stream ticker */}
          <div className="mt-3 pt-2 border-t border-cyan-500/5">
            <DataStream lines={streamLines} />
          </div>
        </GlassPanel>

      </div>

      {/* ── Center: Radar + System status ── */}
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          <MiniRadar active={handDetected} />
          <div className="text-center">
            <p className="text-slate-600 text-[7px] tracking-[0.3em]">SPATIAL AWARENESS</p>
            <p className={`text-[9px] tracking-[0.15em] mt-1 ${handDetected ? 'text-emerald-400' : 'text-slate-500'}`}>
              {handDetected ? 'GESTURE_LOCK // ACTIVE' : 'STANDBY_MODE'}
            </p>
          </div>

          {/* Animated scanning line */}
          <div className="w-32 h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent relative overflow-hidden">
            <motion.div
              className="absolute inset-y-0 w-8 bg-gradient-to-r from-transparent via-cyan-400/40 to-transparent"
              animate={{ left: ['-20%', '120%'] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
            />
          </div>
        </div>

        {/* ── Right panel: Biometrics ── */}
        <GlassPanel delay={0.25} className="p-3.5 w-[210px]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/60 animate-pulse" />
              <p className="text-cyan-400/70 text-[8px] tracking-[0.2em] font-bold">
                BIOMETRICS_LOG
              </p>
            </div>
            {/* Small signal strength indicator */}
            <div className="flex items-end gap-[2px]">
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`w-[2px] rounded-sm ${
                    handDetected ? 'bg-emerald-400/60' : 'bg-slate-700'
                  }`}
                  style={{
                    height: `${3 + i * 3}px`,
                    opacity: handDetected ? 0.4 + i * 0.15 : 0.3,
                  }}
                />
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <DataRow label="HEART_RATE" value="72" unit="BPM" />
            <DataRow label="STABILITY" value={handDetected ? '94.2' : '99.8'} unit="%" color={handDetected ? 'text-emerald-400' : 'text-cyan-300'} />
            <DataRow
              label="HAND_LINK"
              value={handDetected ? 'STREAMING' : '[ AWAITING INPUT ]'}
              color={handDetected ? 'text-emerald-400' : 'text-slate-500'}
            />
            <DataRow label="GESTURE_BUF" value={handDetected ? '0x7F3A' : '0x0000'} color="text-cyan-300" />
            <DataRow label="POSE_CONF" value={handDetected ? '0.974' : '0.000'} />
          </div>

          {/* Biometric wave mini-visualization */}
          <div className="mt-3 pt-2 border-t border-cyan-500/5">
            <div className="flex items-end gap-[2px] h-5">
              {Array.from({ length: 20 }).map((_, i) => (
                <motion.span
                  key={i}
                  className="w-[3px] rounded-sm bg-cyan-400/30"
                  animate={{
                    height: [3 + Math.random() * 12, 3 + Math.random() * 12, 3 + Math.random() * 12],
                  }}
                  transition={{ duration: 1 + Math.random(), repeat: Infinity, ease: 'easeInOut', delay: i * 0.1 }}
                />
              ))}
            </div>
          </div>
        </GlassPanel>
      </div>

      {/* ═══ BOTTOM BAR — Glass panel ═══ */}
      <GlassPanel delay={0.35} className="mx-6 mb-4 px-4 py-2.5 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <span className="text-slate-600 text-[8px] tracking-[0.15em]">
            GRID_64x64
          </span>
          <span className="w-px h-2.5 bg-slate-700/50" />
          <span className="text-slate-600 text-[8px] tracking-[0.15em]">
            RENDER_READY
          </span>
          <span className="w-px h-2.5 bg-slate-700/50" />
          {handDetected ? (
            <span className={`text-[8px] tracking-[0.15em] flex items-center gap-1 ${
              calibrating ? 'text-amber-400/70' : calibrated ? 'text-emerald-400/70' : 'text-cyan-400/70'
            }`}>
              <span className={`w-1 h-1 rounded-full ${
                calibrating ? 'bg-amber-400 animate-pulse' : calibrated ? 'bg-emerald-400' : 'bg-cyan-400 animate-pulse'
              }`} />
              {calibrating ? 'CALIBRATING...' : calibrated ? 'GESTURE_READY' : 'HAND_DETECTED'}
            </span>
          ) : (
            <span className="text-slate-600 text-[8px] tracking-[0.15em] flex items-center gap-1">
              <span className="w-1 h-1 bg-slate-600 rounded-full" />
              NO_HAND
            </span>
          )}
          <span className="w-px h-2.5 bg-slate-700/50" />
          <span className="text-emerald-400/50 text-[8px] tracking-[0.15em] flex items-center gap-1">
            <span className="w-1 h-1 bg-emerald-400/60 rounded-full animate-pulse" />
            ALL_SYSTEMS_NOMINAL
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-slate-600 text-[8px] tracking-[0.15em]">
            GPU // RENDER_PIPE
          </span>
          <span className="w-px h-2.5 bg-slate-700/50" />
          <span className="text-cyan-400/40 text-[8px] tracking-[0.15em]">
            FRAME_SYNC // 60FPS
          </span>
        </div>
      </GlassPanel>
    </div>
  );
};
