'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { SuitGestureState } from '../../hooks/useJarvisSuit';

// ────────────────────────────────────────────────────
// Armor data
// ────────────────────────────────────────────────────

interface ArmorSpec {
  mark: string;
  name: string;
  color: string;
  accent: string;
  role: string;
}

const ARMORS: ArmorSpec[] = [
  { mark: 'MARK I',    name: '原始原型',    color: '#8a8a8a', accent: '#6b4423', role: '首套战甲·山洞逃生' },
  { mark: 'MARK III',  name: '经典红金',    color: '#cc2222', accent: '#d4a017', role: '主力战甲·标准配置' },
  { mark: 'MARK V',    name: '便携手提箱',  color: '#cc2222', accent: '#c0c0c0', role: '折叠便携·紧急出动' },
  { mark: 'MARK VII',  name: '翼装背包',    color: '#cc2222', accent: '#d4a017', role: '空中优势·快速部署' },
  { mark: 'MARK XLII', name: '浪子模块',    color: '#d4a017', accent: '#cc2222', role: '模块化·远程遥控' },
  { mark: 'MARK XLIII',name: '奥创纪元',    color: '#cc2222', accent: '#d4a017', role: '强化版·对奥创战甲' },
  { mark: 'MARK XLIV', name: '反浩克',      color: '#cc2222', accent: '#1a5276', role: '重型装甲·浩克级力量' },
  { mark: 'MARK L',    name: '纳米科技',    color: '#cc2222', accent: '#d4a017', role: '纳米技术·未来战甲' },
];

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

interface ArmorSelectorProps {
  open: boolean;
  onClose: () => void;
  suitGesture: SuitGestureState;
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const ArmorSelector: React.FC<ArmorSelectorProps> = ({
  open,
  onClose,
  suitGesture,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  // Gesture navigation
  useEffect(() => {
    if (!open) return;
    if (suitGesture.swipeDown) {
      setSelectedIdx((i) => {
        const next = Math.min(i + 1, ARMORS.length - 1);
        return next;
      });
    } else if (suitGesture.swipeUp) {
      setSelectedIdx((i) => {
        const next = Math.max(i - 1, 0);
        return next;
      });
    }
  }, [open, suitGesture.swipeDown, suitGesture.swipeUp]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, x: 50, scale: 0.95 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 50, scale: 0.95 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="absolute top-20 right-6 z-50 pointer-events-auto"
        >
          <div
            className="w-[320px] font-mono rounded border border-cyan-500/20 bg-black/85 backdrop-blur-xl
              shadow-[0_0_40px_rgba(0,243,255,0.08)] overflow-hidden"
          >
            {/* ── Header ──────────────────────────── */}
            <div className="px-5 py-3 border-b border-cyan-500/15 flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-cyan-300 text-[11px] tracking-[0.2em] font-bold">
                IRON MAN ARMOR SUIT
              </span>
              <button
                onClick={onClose}
                className="ml-auto text-slate-500 hover:text-cyan-400 text-[10px] cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            {/* ── Armor list ───────────────────────── */}
            <div className="py-2 max-h-[380px] overflow-hidden">
              {ARMORS.map((armor, idx) => {
                const isSelected = idx === selectedIdx;
                const isExpanded = idx === expandedIdx;
                return (
                  <div key={armor.mark}>
                    <button
                      onClick={() => {
                        setSelectedIdx(idx);
                        setExpandedIdx(isExpanded ? null : idx);
                      }}
                      className={`
                        w-full flex items-center gap-3.5 px-5 py-3 text-left cursor-pointer
                        transition-all duration-200 border-l-[3px]
                        ${isSelected
                          ? 'bg-cyan-950/20 border-l-cyan-400'
                          : 'border-l-transparent hover:bg-cyan-950/8 hover:border-l-cyan-500/20'}
                      `}
                    >
                      {/* Arc reactor mini */}
                      <div className="relative shrink-0 w-[30px] h-[30px] flex items-center justify-center">
                        <svg viewBox="0 0 30 30" className="absolute inset-0 w-full h-full">
                          <circle
                            cx="15" cy="15" r="12"
                            fill="none"
                            stroke={isSelected ? armor.accent : 'rgba(148,163,184,0.25)'}
                            strokeWidth="1.2"
                            strokeDasharray="2.5 3"
                          >
                            {isSelected && (
                              <animateTransform
                                attributeName="transform" type="rotate"
                                from={`0 15 15`} to={`360 15 15`}
                                dur="4s" repeatCount="indefinite"
                              />
                            )}
                          </circle>
                          <circle
                            cx="15" cy="15" r="8"
                            fill="none"
                            stroke={isSelected ? armor.color : 'rgba(148,163,184,0.15)'}
                            strokeWidth="1"
                          />
                        </svg>
                        <span
                          className="w-[10px] h-[10px] rounded-full"
                          style={{ backgroundColor: armor.color }}
                        />
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className={`text-[10px] font-bold tracking-[0.15em] ${
                          isSelected ? 'text-cyan-200' : 'text-slate-400'
                        }`}>
                          {armor.mark}
                        </p>
                        <p className={`text-[9px] tracking-[0.1em] ${
                          isSelected ? 'text-cyan-400/70' : 'text-slate-500'
                        }`}>
                          {armor.name}
                        </p>
                      </div>

                      {/* Expand/collapse indicator */}
                      <span className={`text-[9px] transition-transform duration-200 ${
                        isSelected ? 'text-cyan-400' : 'text-slate-600'
                      } ${isExpanded ? 'rotate-90' : ''}`}>
                        ▶
                      </span>
                    </button>

                    {/* ── Expanded detail ────────────── */}
                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden"
                        >
                          <div
                            className="mx-5 mb-3 px-3.5 py-2.5 rounded border border-cyan-500/10 bg-cyan-950/10"
                            style={{ borderLeftColor: armor.accent, borderLeftWidth: 2 }}
                          >
                            <div className="flex items-center gap-3 mb-1.5">
                              {/* Color swatch */}
                              <div className="flex gap-1">
                                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: armor.color }} />
                                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: armor.accent }} />
                              </div>
                              <span className="text-cyan-400/80 text-[9px] tracking-[0.1em] font-bold">
                                {armor.mark}
                              </span>
                            </div>
                            <p className="text-slate-400 text-[8px] tracking-[0.1em] leading-relaxed">
                              {armor.role}
                            </p>
                            <p className="text-slate-600 text-[7px] tracking-[0.1em] mt-1.5">
                              STATUS: {isSelected ? 'SELECTED' : 'AVAILABLE'}
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            {/* ── Footer ───────────────────────────── */}
            <div className="px-5 py-2.5 border-t border-cyan-500/10 text-[7px] text-slate-600 text-center tracking-[0.15em]">
              SWIPE ↑↓ · CLICK / POINT TO EXPAND
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
