'use client';

import React, { useEffect, useState, useRef } from 'react';
import { jarvisDetector, type DetectedObject } from '../../utils/jarvisObjectDetector';
import { jarvisAudio } from '../../utils/jarvisAudio';

// ────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────

interface ObjectScannerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  disabled?: boolean;
}

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const ObjectScanner: React.FC<ObjectScannerProps> = ({ videoRef, disabled }) => {
  const [items, setItems] = useState<DetectedObject[]>([]);
  const [modelReady, setModelReady] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const lastSpoken = useRef('');

  // 加载模型
  useEffect(() => {
    console.log('[Scanner] Initializing AI model...');
    let cancelled = false;
    jarvisDetector.initModel().then(() => {
      if (cancelled) return;
      if (jarvisDetector.ready) {
        console.log('[Scanner] Model ready!');
        setModelReady(true);
      } else if (jarvisDetector.error) {
        console.error('[Scanner] Model error:', jarvisDetector.error);
        setModelError(jarvisDetector.error);
      }
    });
    return () => { cancelled = true; };
  }, []);

  // 检测 video 是否就绪
  useEffect(() => {
    const check = () => {
      const v = videoRef.current;
      if (v && v.readyState >= 2 && v.videoWidth > 0) {
        setVideoReady(true);
      } else {
        requestAnimationFrame(check);
      }
    };
    check();
  }, [videoRef]);

  // 定时扫描（仅模型+视频都就绪时）
  useEffect(() => {
    if (disabled || !modelReady || !videoReady) {
      setItems([]);
      return;
    }

    console.log('[Scanner] Starting scan loop...');

    const interval = setInterval(async () => {
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2) return;
      const result = await jarvisDetector.scanFrame(vid, 0.5); // 降到 0.5 置信度
      console.log('[Scanner] Scan result:', result.length, 'items');
      setItems(result);

      if (result.length > 0) {
        const top = result[0].class;
        if (top !== lastSpoken.current) {
          lastSpoken.current = top;
          jarvisAudio.speak(
            `Sir, system identifies a ${top} in view.`,
          );
        }
      } else {
        lastSpoken.current = '';
      }
    }, 500);

    return () => clearInterval(interval);
  }, [videoRef, disabled, modelReady, videoReady]);

  if (disabled) return null;

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none">
      {/* ═══ 左侧扫描面板（可点击） ═══ */}
      <div
        className="absolute left-[40px] bottom-[150px] w-[260px] font-mono rounded
          border-l-[3px] border-l-cyan-400 bg-[rgba(5,15,25,0.6)] backdrop-blur-md
          px-4 py-3 shadow-[0_0_15px_rgba(0,255,204,0.08)] pointer-events-auto cursor-pointer
          select-none"
        style={{ borderLeftColor: '#00ffcc' }}
        onClick={() => {
          // 点击面板重新播报当前物品
          if (items.length > 0) {
            jarvisAudio.speak(`System scan complete. ${items.length} object${items.length > 1 ? 's' : ''} identified. Top match: ${items[0].class}.`);
          } else {
            jarvisAudio.speak('Scanning environment. No objects detected.');
          }
        }}
      >
        <div className="flex items-center gap-2 mb-2 pb-2 border-b border-cyan-500/20">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
          <span className="text-cyan-400/80 text-[9px] tracking-[0.15em]">
            TARGET ACQUISITION SYSTEM
          </span>
        </div>

        {/* 状态指示 */}
        {modelError && (
          <div className="text-red-400/80 text-[8px] mb-2 leading-relaxed">
            ⚠ AI MODEL ERROR<br/>{modelError.slice(0, 60)}
          </div>
        )}
        {!modelReady && !modelError && (
          <div className="text-amber-400/70 text-[9px] animate-pulse mb-2">
            ↓ LOADING AI MODEL...
          </div>
        )}
        {modelReady && !videoReady && (
          <div className="text-amber-400/70 text-[9px] animate-pulse mb-2">
            ↓ WAITING FOR CAMERA...
          </div>
        )}

        {modelReady && videoReady && items.length === 0 ? (
          <div className="text-amber-400/70 text-[10px] tracking-[0.15em] animate-pulse">
            ⏳ SCANNING ENVIRONMENT...
          </div>
        ) : (
          items.map((item, i) => (
            <div key={i} className="mb-2 pb-2 border-b border-cyan-500/10 last:border-0">
              <div className="flex justify-between items-center">
                <span className="text-cyan-300 text-[10px] font-bold tracking-[0.1em]">
                  ▸ {item.class.toUpperCase()}
                </span>
                <span className="text-cyan-400/60 text-[8px]">
                  {(item.score * 100).toFixed(0)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-cyan-950/30 rounded-full mt-1 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 rounded-full transition-all duration-300"
                  style={{ width: `${item.score * 100}%` }}
                />
              </div>
            </div>
          ))
        )}
        <div className="text-slate-600/50 text-[7px] tracking-[0.1em] text-center mt-1">
          AI SCAN // {(modelReady && videoReady) ? 'ACTIVE' : 'INIT'}
        </div>
      </div>

      {/* ═══ 叠加瞄准框 ═══ */}
      {modelReady && videoReady && items.map((item, i) => {
        const [x, y, w, h] = item.bbox;
        const vid = videoRef.current;
        if (!vid || !vid.videoWidth) return null;
        const pctX = (x / vid.videoWidth) * 100;
        const pctY = (y / vid.videoHeight) * 100;
        const pctW = (w / vid.videoWidth) * 100;
        const pctH = (h / vid.videoHeight) * 100;

        return (
          <div
            key={i}
            className="absolute border border-dashed border-cyan-400/60
              shadow-[0_0_10px_rgba(0,255,204,0.15)] transition-all duration-200"
            style={{
              left: `${pctX}%`,
              top: `${pctY}%`,
              width: `${pctW}%`,
              height: `${pctH}%`,
            }}
          >
            <span
              className="absolute -top-4 left-0 bg-cyan-400 text-black text-[8px]
                font-bold px-1 py-0.5 tracking-[0.05em] whitespace-nowrap"
            >
              {item.class.toUpperCase()}
            </span>
          </div>
        );
      })}
    </div>
  );
};
