'use client';

import * as cocoSsd from '@tensorflow-models/coco-ssd';

// ────────────────────────────────────────────────────
// JARVIS 物品识别器
// 使用 COCO-SSD (lite_mobilenet_v2) 实时扫描摄像头画面
// ────────────────────────────────────────────────────

export interface DetectedObject {
  class: string;
  score: number;
  bbox: [number, number, number, number]; // [x, y, width, height]
}

class JarvisObjectDetector {
  private model: cocoSsd.ObjectDetection | null = null;
  private initializing = false;
  private _error: string | null = null;
  private _ready = false;

  get ready(): boolean {
    return this._ready;
  }

  get error(): string | null {
    return this._error;
  }

  /** 异步加载模型（页面加载时调用一次即可） */
  async initModel(): Promise<void> {
    if (this.model || this.initializing) return;
    this.initializing = true;
    this._error = null;
    try {
      console.log('[JARVIS] Loading COCO-SSD model (lite_mobilenet_v2)...');
      this.model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
      this._ready = true;
      console.log('[JARVIS] Object detection AI loaded.');
    } catch (e: any) {
      this._error = e?.message || 'Unknown error loading model';
      console.error('[JARVIS] Failed to load detection model:', e);
    }
    this.initializing = false;
  }

  /** 单帧扫描，返回置信度 > minScore 的预测结果 */
  async scanFrame(
    video: HTMLVideoElement,
    minScore: number = 0.6,
  ): Promise<DetectedObject[]> {
    if (!this.model || !video || video.readyState < 2) return [];
    try {
      const predictions = await this.model.detect(video);
      return predictions
        .filter((p) => p.score > minScore)
        .map((p) => ({
          class: p.class,
          score: p.score,
          bbox: p.bbox as [number, number, number, number],
        }));
    } catch {
      return [];
    }
  }
}

export const jarvisDetector = new JarvisObjectDetector();
