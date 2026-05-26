'use client';

import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ────────────────────────────────────────────────────
// Boot sequence stages
// ────────────────────────────────────────────────────

interface BootStage {
  label: string;
  status: 'pending' | 'running' | 'done';
}

const BOOT_STAGES: BootStage[] = [
  { label: 'INITIALIZING CORE SYSTEMS', status: 'pending' },
  { label: 'CALIBRATING HOLOGRAPHIC MATRIX', status: 'pending' },
  { label: 'SYNCING GESTURE INTERFACE', status: 'pending' },
  { label: 'ESTABLISHING NEURAL LINK', status: 'pending' },
  { label: 'LOADING ENVIRONMENTAL SENSORS', status: 'pending' },
  { label: 'JARVIS OS v3.7 // STANDING BY', status: 'pending' },
];

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

interface JarvisBootScreenProps {
  onComplete: () => void;
}

export const JarvisBootScreen: React.FC<JarvisBootScreenProps> = ({ onComplete }) => {
  const [visible, setVisible] = useState(true);
  const [stages, setStages] = useState<BootStage[]>(BOOT_STAGES);
  const [currentStage, setCurrentStage] = useState(0);
  const [progress, setProgress] = useState(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Run boot sequence — runs exactly once on mount
  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      for (let i = 0; i < BOOT_STAGES.length; i++) {
        if (cancelled) return;
        setCurrentStage(i);

        setStages((prev) =>
          prev.map((s, idx) => ({
            ...s,
            status: idx < i ? 'done' : idx === i ? 'running' : 'pending',
          })),
        );

        const duration = i === BOOT_STAGES.length - 1 ? 1200 : 350 + Math.random() * 200;
        await new Promise((r) => setTimeout(r, duration));
      }

      for (let p = 0; p <= 100; p += 2) {
        if (cancelled) return;
        setProgress(p);
        await new Promise((r) => setTimeout(r, 10));
      }

      await new Promise((r) => setTimeout(r, 600));
      if (cancelled) return;
      setProgress(100);
      setBootComplete(true);
    };

    run();
    return () => { cancelled = true; };
  }, []);

  const [bootComplete, setBootComplete] = useState(false);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: 'easeInOut' }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060a12]"
        >
          {/* ── Scanning ring animation ────────────── */}
          <div className="relative w-40 h-40 mb-12">
            {/* Outer ring */}
            <svg
              className="absolute inset-0 w-full h-full"
              viewBox="0 0 160 160"
            >
              <defs>
                <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="rgba(0, 243, 255, 0.8)" />
                  <stop offset="50%" stopColor="rgba(0, 150, 255, 0.3)" />
                  <stop offset="100%" stopColor="rgba(0, 243, 255, 0.8)" />
                </linearGradient>
              </defs>
              {/* Base ring */}
              <circle
                cx="80" cy="80" r="70"
                fill="none"
                stroke="rgba(0, 243, 255, 0.08)"
                strokeWidth="1"
              />
              {/* Scanning arc */}
              <motion.circle
                cx="80" cy="80" r="70"
                fill="none"
                stroke="url(#ringGrad)"
                strokeWidth="1.5"
                strokeDasharray="440"
                strokeDashoffset={440}
                animate={{ strokeDashoffset: [440, 0] }}
                transition={{ duration: 2.5, ease: 'easeInOut' }}
              />
              {/* Scanning line — rotates */}
              <motion.line
                x1="80" y1="10"
                x2="80" y2="150"
                stroke="rgba(0, 243, 255, 0.15)"
                strokeWidth="0.5"
                animate={{ rotate: [0, 360] }}
                transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                style={{ transformOrigin: '80px 80px' }}
              />
            </svg>

            {/* Center dot */}
            <motion.div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-cyan-400"
              animate={{
                scale: [1, 1.3, 1],
                opacity: [0.6, 1, 0.6],
                boxShadow: [
                  '0 0 10px rgba(0, 243, 255, 0.4)',
                  '0 0 25px rgba(0, 243, 255, 0.8)',
                  '0 0 10px rgba(0, 243, 255, 0.4)',
                ],
              }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
            />
          </div>

          {/* ── Title ──────────────────────────────── */}
          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.6 }}
            className="font-mono text-[11px] tracking-[0.35em] text-cyan-400 mb-8"
          >
            J.A.R.V.I.S
          </motion.h1>

          {/* ── Boot stages ────────────────────────── */}
          <div className="space-y-2.5 mb-8">
            {stages.map((stage, i) => (
              <motion.div
                key={stage.label}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: i <= currentStage + 1 ? 1 : 0, x: 0 }}
                className="flex items-center gap-3 font-mono text-[9px] tracking-[0.15em]"
              >
                {/* Status dot */}
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    stage.status === 'done'
                      ? 'bg-emerald-400'
                      : stage.status === 'running'
                        ? 'bg-cyan-400 animate-pulse'
                        : 'bg-slate-700'
                  }`}
                />
                {/* Label */}
                <span
                  className={`${
                    stage.status === 'done'
                      ? 'text-emerald-400/80'
                      : stage.status === 'running'
                        ? 'text-cyan-300'
                        : 'text-slate-600'
                  }`}
                >
                  {stage.label}
                </span>
                {/* Status indicator */}
                {stage.status === 'done' && (
                  <span className="text-emerald-400/50">[OK]</span>
                )}
                {stage.status === 'running' && (
                  <span className="text-cyan-400/50 animate-pulse">[LOADING...]</span>
                )}
              </motion.div>
            ))}
          </div>

          {/* ── Progress bar ───────────────────────── */}
          <div className="w-64 h-px bg-slate-800 relative overflow-hidden">
            <motion.div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-cyan-500 to-blue-400"
              style={{ width: `${progress}%` }}
              initial={{ width: '0%' }}
            />
          </div>
          <motion.p className="font-mono text-[8px] text-slate-600 mt-2 tracking-[0.2em]">
            SYSTEM INITIALIZATION {progress}%
          </motion.p>

          {/* ── CONNECT INTERFACE button ──────────── */}
          {bootComplete && (
            <motion.button
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3, duration: 0.6 }}
              onClick={() => {
                setVisible(false);
                setTimeout(() => onCompleteRef.current?.(), 800);
              }}
              className="mt-10 font-mono text-[10px] tracking-[0.25em] cursor-pointer select-none
                px-8 py-3 rounded border border-cyan-500/40 bg-transparent
                text-cyan-300 hover:text-white hover:border-cyan-400 hover:bg-cyan-950/20
                transition-all duration-300 shadow-[0_0_20px_rgba(0,243,255,0.06)]
                hover:shadow-[0_0_30px_rgba(0,243,255,0.15)]"
            >
              CONNECT INTERFACE
            </motion.button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
