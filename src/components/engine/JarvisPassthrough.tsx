'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { useJarvisGesture } from '../../hooks/useJarvisGesture';
import { SceneContainer } from '../scene/SceneContainer';
import { HUDOverlay } from './HUDOverlay';
import { ReactorPanel, JarvisSettings, DEFAULT_SETTINGS } from './ReactorPanel';
import { JarvisBootScreen } from './JarvisBootScreen';
import { ArcReactorIcon } from './ArcReactorIcon';
import { ArmorSelector } from './ArmorSelector';
import { ObjectScanner } from './ObjectScanner';
import { AgentStatusDot, useJarvisAgent } from '../../hooks/useJarvisAgent';
import { useJarvisVoiceAgent } from '../../hooks/useJarvisVoiceAgent';
import { useJarvisSuit } from '../../hooks/useJarvisSuit';
import { jarvisAudio } from '../../utils/jarvisAudio';
import type { HologramState } from '../scene/HologramEarth';

// ────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────

export const JarvisPassthrough: React.FC = () => {
  // ── Shared gesture pipeline (single MediaPipe + single camera) ─
  const {
    stateRef: gestureRef, scriptsReady, nodes,
    videoRef: gestureVideoRef, stream: gestureStream, cameraStatus,
  } = useJarvisGesture();
  const displayVideoRef = useRef<HTMLVideoElement | null>(null);

  // Sync gesture camera stream → passthrough display video (single getUserMedia)
  useEffect(() => {
    const dv = displayVideoRef.current;
    if (dv && gestureStream) {
      dv.srcObject = gestureStream;
      if (dv.paused) dv.play().catch(() => {});
    }
  }, [gestureStream]);

  const [timestamp, setTimestamp] = useState('');
  const [bootComplete, setBootComplete] = useState(false);

  // ── Settings (ReactorPanel controls) ────────────
  const [settings, setSettings] = useState<JarvisSettings>(DEFAULT_SETTINGS);

  const updateSettings = useCallback((change: Partial<JarvisSettings>) => {
    setSettings((prev) => ({ ...prev, ...change }));
  }, []);

  // ── Hologram state ref — engine mode shared with SceneContainer ─
  const hologramStateRef = useRef<HologramState | null>(null);
  const mapActive = hologramStateRef.current?.engine === 'MICRO';

  // ── Zoom reset trigger (切回地球) ────────────────
  const resetZoomRef = useRef(false);

  // ── Suit selector state ────────────────────────
  const suitGesture = useJarvisSuit(gestureRef);
  const [suitPanelOpen, setSuitPanelOpen] = useState(false);
  const [aimingAtIcon, setAimingAtIcon] = useState(false); // for icon highlight
  const [showArmor, setShowArmor] = useState(false); // full-screen armor mode
  const [isDanger, setIsDanger] = useState(false); // ⚠️ 红色警报

  // ── AI Agent 指令监听 (Claude Code / DeepSeek) ─
  useJarvisAgent((action) => {
    if (action === 'OPEN_ARMOR') setShowArmor(true);
    else if (action === 'CLOSE_ARMOR') setShowArmor(false);
  });

  // ── 语音助手 + DeepSeek 直连 ───────────────
  const { isThinking: deepseekThinking } = useJarvisVoiceAgent(
    setShowArmor,
    undefined,
    bootComplete, // 只有点击 CONNECT INTERFACE 后才启动语音
  );

  // ── 'A' key toggles armor mode ────────────────
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'a' && !e.repeat) {
        setShowArmor((prev) => {
          const next = !prev;
          if (next) setSuitPanelOpen(true);  // entering armor mode → open panel
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // ── Gesture: point near top-right + hold 2s → open selector ─
  const iconRectRef = useRef({ x: 0, y: 0, w: 250, h: 250 });
  const hoverStartRef = useRef(0); // timestamp when cursor entered icon zone
  useEffect(() => {
    const updateRect = () => {
      const w = window.innerWidth;
      iconRectRef.current = { x: w - 260, y: 0, w: 260, h: 260 };
    };
    updateRect();
    window.addEventListener('resize', updateRect);
    return () => window.removeEventListener('resize', updateRect);
  }, []);

  // Poll gesture state (rAF-based, reads refs directly — no stale closure)
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (suitPanelOpen) {
        setAimingAtIcon(false);
        return;
      }
      const gs = gestureRef.current;
      if (!gs?.handPresent || !gs.landmarks) {
        hoverStartRef.current = 0;
        setAimingAtIcon(false);
        return;
      }
      // Pointing detection (relaxed — index tip just needs to be higher than others)
      const lm = gs.landmarks;
      const iTip = lm[25], mTip = lm[37], rTip = lm[49], pTip = lm[61];
      const pointing = iTip < mTip - 0.01 && iTip < rTip && iTip < pTip;
      if (!pointing) {
        hoverStartRef.current = 0;
        setAimingAtIcon(false);
        return;
      }
      const r = iconRectRef.current;
      const inZone = gs.cursorX >= r.x && gs.cursorY >= r.y;
      if (!inZone) {
        hoverStartRef.current = 0;
        setAimingAtIcon(false);
        return;
      }
      setAimingAtIcon(true);
      // Cursor is pointing at the icon zone → start/continue timer
      if (hoverStartRef.current === 0) {
        hoverStartRef.current = Date.now();
      } else if (Date.now() - hoverStartRef.current >= 2000) {
        setSuitPanelOpen(true);
        setAimingAtIcon(false);
        hoverStartRef.current = 0;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [suitPanelOpen]);

  // ── Danger detection (hand distance out of safe bounds) ─
  const isDangerRef = useRef(false);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const gs = gestureRef.current;
      if (!gs?.handPresent || gs.handCount < 2 || !gs.landmarks || !gs.secondLandmarks) {
        if (isDangerRef.current) {
          isDangerRef.current = false;
          setIsDanger(false);
        }
        return;
      }
      const h1x = gs.landmarks[0], h1y = gs.landmarks[1];
      const h2x = gs.secondLandmarks[0], h2y = gs.secondLandmarks[1];
      const dist = Math.sqrt((h1x - h2x) ** 2 + (h1y - h2y) ** 2);
      const danger = dist > 0.75 || dist < 0.15;
      if (danger !== isDangerRef.current) {
        isDangerRef.current = danger;
        setIsDanger(danger);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ── Audio: 战甲启动音效 + 贾维斯语音 ──────
  useEffect(() => {
    if (showArmor) {
      jarvisAudio.playBoot();
      jarvisAudio.playAmbient();
      // "为您效劳，先生。所有系统运行正常。"
      jarvisAudio.speak("At your service, sir. All systems are fully operational.", 600);
    } else {
      jarvisAudio.stopAmbient();
    }
  }, [showArmor]);

  // ── Audio: 警报音效 + 贾维斯警告 ───────────
  useEffect(() => {
    if (showArmor && isDanger) {
      jarvisAudio.playAlarm();
      // "紧急情况，先生。检测到边界溢出。请立即控制。"
      jarvisAudio.speak("Critical danger, sir. Boundary breach detected. Core power is destabilizing.");
    } else {
      jarvisAudio.stopAlarm();
      // 危险解除
      if (showArmor && !isDanger) {
        jarvisAudio.speak("Threat cleared. System stabilizing.", 300);
      }
    }
  }, [isDanger, showArmor]);

  // ── Hand detection status (for HUD display) ─────
  const handDetected = !!(gestureRef.current?.handPresent ?? false);

  // ── Hand center for 3D HUD tilt (normalized -1..1) ─
  const gsForHUD = gestureRef.current;
  const handHUDrX = gsForHUD?.cursorX != null
    ? ((gsForHUD.cursorX / (typeof window !== 'undefined' ? window.innerWidth : 1920)) - 0.5) * 2 : 0;
  const handHUDrY = gsForHUD?.cursorY != null
    ? ((gsForHUD.cursorY / (typeof window !== 'undefined' ? window.innerHeight : 1080)) - 0.5) * 2 : 0;

  // ── Clock ticker (rAF-based instead of setInterval) ─
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const now = new Date();
      setTimestamp(
        now.toLocaleTimeString('en-US', { hour12: false }) +
          '.' +
          String(now.getMilliseconds()).padStart(3, '0'),
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ── Render ───────────────────────────────────────
  return (
    <>
      {/* ═══ Boot Screen (z-50) ═══ */}
      {!bootComplete && (
        <JarvisBootScreen onComplete={() => setBootComplete(true)} />
      )}

      <div className="relative w-screen h-screen overflow-hidden bg-transparent" style={{ opacity: bootComplete ? 1 : 0, transition: 'opacity 0.5s' }}>
      {/* MediaPipe scripts + hidden camera video (shared gesture pipeline) */}
      {nodes}

      {/* ═══ Layer 1 (z-10): Camera Passthrough + Cyberpunk Grading ═══ */}
      <div
        className="absolute inset-0 z-10 pointer-events-none"
        style={{ opacity: mapActive ? 0 : 1, transition: 'opacity 0.6s ease' }}
      >
        {/* Camera video feed (only when enabled) */}
        {settings.cameraEnabled && (
          <video
            ref={displayVideoRef}
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              filter: 'grayscale(1) brightness(0.45) contrast(1.6)',
              mixBlendMode: 'screen',
              transform: 'scaleX(-1)',
            }}
            playsInline
            muted
          />
        )}

        {/* CRT scanline overlay (toggleable) */}
        {settings.scanlinesEnabled && (
          <>
            <div
              className="absolute inset-0"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(0,243,255,0.03) 0px, rgba(0,243,255,0.03) 1px, transparent 1px, transparent 3px)',
                pointerEvents: 'none',
              }}
            />
            {/* RGB sub-pixel fringe */}
            <div
              className="absolute inset-0 opacity-30"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,0,0,0.05) 0%, transparent 33%, rgba(0,255,0,0.05) 50%, transparent 66%, rgba(0,0,255,0.05) 100%)',
                mixBlendMode: 'screen',
                pointerEvents: 'none',
              }}
            />
          </>
        )}

        {/* Inner ambient glow — 中心淡蓝光晕 */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% 50%, rgba(0, 150, 255, 0.04) 0%, transparent 60%)',
            pointerEvents: 'none',
          }}
        />

        {/* Vignette — 深海军蓝暗角 */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, transparent 50%, rgba(6, 12, 24, 0.85) 100%)',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* ═══ Layer 2 (z-20): 3D Holographic Engine (地球 + 手势晶格在同一个 Canvas) ═══ */}
      <div className="absolute inset-0 z-20">
        <SceneContainer
          gestureStateRef={gestureRef}
          zoomStateRef={hologramStateRef}
          resetZoomRef={resetZoomRef}
          showArmor={showArmor}
          bloomIntensity={settings.bloomIntensity}
          gestureEnabled={settings.gestureEnabled}
        />
      </div>

      {/* ═══ Layer 3 (z-30): HUD Overlay (地图模式下隐藏) ═══ */}
      <div
        style={{ opacity: mapActive ? 0 : 1, transition: 'opacity 0.6s ease' }}
        className={`absolute inset-0 z-30 ${mapActive ? 'pointer-events-none' : ''}`}
      >
        <HUDOverlay
          timestamp={timestamp}
          cameraStatus={cameraStatus}
          handDetected={handDetected}
          zoom={hologramStateRef.current?.zoom ?? 2}
          engine={hologramStateRef.current?.engine ?? 'MACRO'}
          calibrated={hologramStateRef.current?.calibrated ?? false}
          calibrating={hologramStateRef.current?.calibrating ?? false}
        />
      </div>

      {/* ═══ Layer 4 (z-40): Reactor Panel ═══ */}
      <ReactorPanel
        settings={settings}
        onSettingsChange={updateSettings}
        cameraStatus={cameraStatus}
        gestureActive={handDetected}
      />

      {/* ═══ Layer 5 (z-50): 返回地球按钮 ═══ */}
      {mapActive && (
        <button
          onClick={() => { resetZoomRef.current = true; }}
          className="absolute z-50 bottom-32 left-1/2 -translate-x-1/2 font-mono text-[10px] tracking-[0.2em]
            px-5 py-2 rounded border border-cyan-500/30 bg-black/60 backdrop-blur-md
            text-cyan-300 hover:text-white hover:border-cyan-400/60 hover:bg-cyan-950/20
            transition-all duration-300 cursor-pointer select-none
            shadow-[0_0_20px_rgba(0,243,255,0.08)] hover:shadow-[0_0_30px_rgba(0,243,255,0.2)]
            animate-pulse"
        >
          ← RETURN TO GLOBE
        </button>
      )}

      {/* ═══ Layer 6 (z-50): Arc Reactor Icon (右上角) ═══ */}
      <div className="absolute z-50 top-6 right-6 pointer-events-auto">
        <ArcReactorIcon
          onClick={() => setSuitPanelOpen(!suitPanelOpen)}
          highlighted={aimingAtIcon}
        />
      </div>

      {/* ═══ Layer 7 (z-50): Armor Selector Panel ═══ */}
      <ArmorSelector
        open={suitPanelOpen}
        onClose={() => { setSuitPanelOpen(false); setShowArmor(false); }}
        suitGesture={suitGesture}
      />

    </div>

      {/* ═══ Object Scanner (uses gesture hook's hidden video for frame scanning) ═══ */}
      <ObjectScanner videoRef={gestureVideoRef} disabled={showArmor} />

      {/* ═══ Agent 状态指示灯 ═══ */}
      <AgentStatusDot />

      {/* ═══ DeepSeek 思考状态 ═══ */}
      {deepseekThinking && (
        <div
          className="fixed z-[70] font-mono text-[10px] tracking-[0.2em] text-amber-400/80 animate-pulse select-none"
          style={{ left: '50%', top: 40, transform: 'translateX(-50%)' }}
        >
          ⚡ JARVIS IS THINKING...
        </div>
      )}

      {/* ═══ Cinematic Combat HUD (outside main container) ═══ */}
      {showArmor && (
        <div
          className={`fixed inset-0 z-[60] pointer-events-none overflow-hidden ${isDanger ? 'hud-danger-active' : ''}`}
          style={{
            boxShadow: isDanger ? 'inset 0 0 100px rgba(255, 51, 102, 0.4)' : 'inset 0 0 100px rgba(0, 255, 204, 0.2)',
            background: isDanger
              ? 'radial-gradient(circle, rgba(30,5,10,0) 40%, rgba(20,2,5,0.7) 100%)'
              : 'radial-gradient(circle, rgba(5,15,25,0) 40%, rgba(2,8,18,0.6) 100%)',
            transform: `perspective(1000px) rotateX(${-handHUDrY * 15}deg) rotateY(${handHUDrX * 15}deg)`,
            transition: 'transform 0.1s ease-out, background 0.3s ease',
            fontFamily: '"Courier New", Courier, monospace',
          }}
        >
          {/* ══ Flash overlay (danger only) ══ */}
          {isDanger && <div className="danger-overlay-flash" />}

          {/* ══ Top indicator ══ */}
          <div className={`absolute top-6 left-1/2 -translate-x-1/2 font-mono text-[10px] tracking-[0.3em] z-10 ${isDanger ? 'text-red-400' : 'text-cyan-400/60'} animate-pulse`}>
            {isDanger ? '⚠ PROXIMITY ALERT' : 'ARMOR MODE'} // [A] TO EXIT
          </div>

          {/* ══ 1. 扫描线 ══ */}
          <div className="absolute inset-0" style={{
            background: 'linear-gradient(rgba(18,16,16,0) 50%, rgba(0,0,0,0.25) 50%), linear-gradient(90deg, rgba(255,0,0,0.06), rgba(0,255,0,0.02), rgba(0,0,255,0.06))',
            backgroundSize: '100% 4px, 6px 100%',
            opacity: 0.4,
          }} />

          {/* ══ 2. 中央准星 ══ */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: 300, height: 300 }}>
            <div className="absolute inset-0 border-2 border-dashed rounded-full"
              style={{ borderColor: isDanger ? '#ff3366' : '#00ffcc', opacity: 0.6, animation: 'spinClockwise 10s linear infinite' }} />
            <div className="absolute" style={{ top: '15%', left: '15%', width: '70%', height: '70%',
              border: `1px solid ${isDanger ? '#ff3366' : '#00ffcc'}`, borderRadius: '50%', opacity: 0.8,
              animation: 'spinCounterClockwise 5s linear infinite' }} />
            <div className="absolute top-1/2 left-[35%]" style={{ width: '30%', height: 2, background: '#ff3366' }} />
            <div className="absolute left-1/2 top-[35%]" style={{ height: '30%', width: 2, background: '#ff3366' }} />
            <div className={`absolute ${isDanger ? 'text-red-400' : 'text-pink-500'}`} style={{ top: '42%', left: '30%', fontSize: 10 }}>
              {isDanger ? '⚠ PROXIMITY WARNING' : 'TARGET LOCK'}
            </div>
          </div>

          {/* ══ 3. 左上诊断 ══ */}
          <div className={`absolute left-[50px] top-[80px] font-mono ${isDanger ? 'text-red-400' : 'text-amber-300'}`} style={{
            width: 320,
            animation: 'hudGlow 2s infinite alternate',
          }}>
            <div style={{ fontSize: 12, letterSpacing: 2, borderBottom: `1px solid ${isDanger ? '#ff3366' : '#ffcc00'}`, paddingBottom: 5 }}>
              {isDanger ? '🛑 SYSTEM OVERLOAD // BOUNDARY BREACH' : '⚠ CRITICAL OVERRIDE // WEAPONS ACTIVE'}
            </div>
            <div style={{ marginTop: 15, fontSize: 14, lineHeight: 1.8 }}>
              {isDanger ? (
                <div>[ STATUS ] : <span className="text-blink" style={{color: '#ff3366'}}>CRITICAL EMERGENCY</span></div>
              ) : (
                <div>[ ARC INTENSITY ] : <span style={{color: '#00ffcc'}}>1.21 GW [OK]</span></div>
              )}
              <div>[ DISTANCE ] : {isDanger ? <span style={{color: '#ff3366'}}>OUT OF RANGE</span> : 'SECURE'}</div>
              {!isDanger && (
                <>
                  <div>[ FLIGHT FLAPS ] : EXTENDED 12°</div>
                  <div>[ REPULSOR CAP ] : 98.2% CHARGED</div>
                </>
              )}
            </div>
            {!isDanger && (
              <div style={{ width: '100%', height: 6, background: 'rgba(255,204,0,0.2)', marginTop: 10, borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: '85%', height: '100%', background: '#ffcc00', animation: 'energyPulse 1s infinite' }} />
              </div>
            )}
          </div>

          {/* ══ 4. 右下热成像 ══ */}
          <div className="absolute right-[50px] bottom-[80px] font-mono"
            style={{ width: 300, color: '#00ffcc', textAlign: 'right' }}>
            <div style={{ fontSize: 11, opacity: 0.7 }}>THREAT DETECTION SYSTEM</div>
            <div style={{ fontSize: 24, fontWeight: 'bold', margin: '5px 0', color: isDanger ? '#ff3366' : '#00ffcc' }}>
              {isDanger ? 'BREACH DETECTED' : 'SENSORS: ON'}
            </div>
            <div style={{ fontSize: 12, color: '#fff', opacity: 0.9 }}>
              <div>HAND_X: {handHUDrX.toFixed(4)}</div>
              <div>HAND_Y: {handHUDrY.toFixed(4)}</div>
              <div>SYS_FRAME_RATE: 60 FPS</div>
            </div>
            <div style={{ fontSize: 10, opacity: 0.4, marginTop: 10, height: 50, overflow: 'hidden' }}>
              0x7FFF3B2E // 0x0000FFCC // SEEKING...<br />
              MARK_85_INIT_SEQUENCE_SUCCESS_PORT_3000<br />
              DIST_CALC_METRIC: {Math.abs(handHUDrX * 100).toFixed(1)}m
            </div>
          </div>
        </div>
      )}

    </>
  );
};
