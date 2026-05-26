'use client';

// ────────────────────────────────────────────────────
// Web Audio API 音效控制器 v3 — 电影级还原
// 参考钢铁侠电影原声：金属共鸣警报 + 机械启动
// ────────────────────────────────────────────────────

class JarvisAudioController {
  private ctx: AudioContext | null = null;
  private ambientNodes: OscillatorNode[] = [];
  private ambientGains: GainNode[] = [];
  private alarmInterval: ReturnType<typeof setInterval> | null = null;
  private voicesLoaded = false;

  constructor() {
    // 预加载语音列表（SpeechSynthesis 异步初始化）
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.getVoices().length > 0) {
        this.voicesLoaded = true;
      } else {
        window.speechSynthesis.onvoiceschanged = () => {
          this.voicesLoaded = true;
        };
      }
    }
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /** 战甲启动音：伺服电机上升 → 机械锁咬合 → 反应堆嗡鸣 */
  playBoot(): void {
    try {
      const ctx = this.ensureCtx();
      const now = ctx.currentTime;

      // 1. 伺服电机启动 — 低频上升嗡鸣
      const servoOsc = ctx.createOscillator();
      const servoGain = ctx.createGain();
      servoOsc.type = 'sawtooth';
      servoOsc.frequency.setValueAtTime(80, now);
      servoOsc.frequency.exponentialRampToValueAtTime(300, now + 0.4);
      servoGain.gain.setValueAtTime(0.0, now);
      servoGain.gain.linearRampToValueAtTime(0.2, now + 0.05);
      servoGain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
      servoOsc.connect(servoGain);
      servoGain.connect(ctx.destination);
      servoOsc.start(now);
      servoOsc.stop(now + 0.55);

      // 2. 机械锁咬合 — 短促金属撞击（x2）
      const clank = (t: number, freq: number) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0, t);
        g.gain.linearRampToValueAtTime(0.35, t);
        g.gain.exponentialRampToValueAtTime(0.01, t + 0.08);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.1);
      };
      clank(now + 0.15, 120);
      clank(now + 0.3, 180);

      // 3. 反应堆核心嗡鸣 — 饱满的合成器音
      const coreOsc = ctx.createOscillator();
      const coreGain = ctx.createGain();
      coreOsc.type = 'sine';
      coreOsc.frequency.setValueAtTime(110, now + 0.2);
      coreOsc.frequency.linearRampToValueAtTime(130, now + 0.6);
      coreGain.gain.setValueAtTime(0.0, now);
      coreGain.gain.linearRampToValueAtTime(0.15, now + 0.35);
      coreGain.gain.exponentialRampToValueAtTime(0.01, now + 0.7);
      coreOsc.connect(coreGain);
      coreGain.connect(ctx.destination);
      coreOsc.start(now + 0.2);
      coreOsc.stop(now + 0.75);

      // 4. 高频尾音 — 系统就绪指示
      const readyOsc = ctx.createOscillator();
      const readyGain = ctx.createGain();
      readyOsc.type = 'sine';
      readyOsc.frequency.setValueAtTime(880, now + 0.6);
      readyGain.gain.setValueAtTime(0.0, now);
      readyGain.gain.linearRampToValueAtTime(0.1, now + 0.6);
      readyGain.gain.exponentialRampToValueAtTime(0.01, now + 0.8);
      readyOsc.connect(readyGain);
      readyGain.connect(ctx.destination);
      readyOsc.start(now + 0.6);
      readyOsc.stop(now + 0.85);
    } catch {
      /* 静默失败 */
    }
  }

  /** 环境白噪音：微弱的电流 + 雷达脉冲底噪 */
  playAmbient(): void {
    try {
      if (this.ambientNodes.length > 0) return;
      const ctx = this.ensureCtx();
      const now = ctx.currentTime;

      // 低频电流哼声
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(55, now);
      gain1.gain.setValueAtTime(0.02, now);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      this.ambientNodes.push(osc1);
      this.ambientGains.push(gain1);

      // 微弱扫描脉冲
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(210, now);
      gain2.gain.setValueAtTime(0.006, now);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now);
      this.ambientNodes.push(osc2);
      this.ambientGains.push(gain2);
    } catch {
      /* 静默失败 */
    }
  }

  stopAmbient(): void {
    for (const n of this.ambientNodes) {
      try { n.stop(); } catch { /* ignore */ }
    }
    this.ambientNodes = [];
    this.ambientGains = [];
  }

  /** 警报音：金属共鸣脉冲 — 电影级低沉警告 */
  playAlarm(): void {
    try {
      if (this.alarmInterval) return;
      const ctx = this.ensureCtx();

      this.alarmInterval = setInterval(() => {
        const now = ctx.currentTime;

        // 主音：440Hz 正弦波 + 轻微失谐副音 = 金属共鸣感
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        gain.gain.setValueAtTime(0.0, now);
        gain.gain.linearRampToValueAtTime(0.25, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.45);

        // 副音：轻微失谐，增加厚度
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(445, now);
        gain2.gain.setValueAtTime(0.0, now);
        gain2.gain.linearRampToValueAtTime(0.12, now + 0.02);
        gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.start(now);
        osc2.stop(now + 0.4);

        // 谐波泛音 — 金属质感
        const harmOsc = ctx.createOscillator();
        const harmGain = ctx.createGain();
        harmOsc.type = 'sine';
        harmOsc.frequency.setValueAtTime(880, now);
        harmGain.gain.setValueAtTime(0.0, now);
        harmGain.gain.linearRampToValueAtTime(0.06, now + 0.02);
        harmGain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        harmOsc.connect(harmGain);
        harmGain.connect(ctx.destination);
        harmOsc.start(now);
        harmOsc.stop(now + 0.25);

      }, 667); // 90 BPM — 沉稳有力的节奏
    } catch {
      /* 静默失败 */
    }
  }

  stopAlarm(): void {
    if (this.alarmInterval) {
      clearInterval(this.alarmInterval);
      this.alarmInterval = null;
    }
  }

  /** 🎙️ 贾维斯语音合成播报（英伦腔 / Web Speech API） */
  speak(text: string, delayMs: number = 0): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const doSpeak = () => {
      window.speechSynthesis.cancel(); // 防止重叠

      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();

      // 寻找英式英语男声
      const jarvisVoice =
        voices.find(v => v.lang.startsWith('en-GB') && /male/i.test(v.name)) ||
        voices.find(v => v.lang.startsWith('en-GB')) ||
        voices.find(v => v.lang.startsWith('en') && /male/i.test(v.name));

      if (jarvisVoice) utterance.voice = jarvisVoice;
      utterance.rate = 1.05;   // 语速稍快，果断
      utterance.pitch = 0.85;  // 低沉磁性
      utterance.volume = 0.9;

      window.speechSynthesis.speak(utterance);
    };

    if (delayMs > 0) {
      setTimeout(doSpeak, delayMs);
    } else {
      doSpeak();
    }
  }

  dispose(): void {
    this.stopAlarm();
    this.stopAmbient();
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
  }
}

export const jarvisAudio = new JarvisAudioController();
