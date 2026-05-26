'use client';

import { useState, useEffect } from 'react';
import { jarvisAudio } from '../utils/jarvisAudio';

// ────────────────────────────────────────────────────
// 语音助手 + DeepSeek 直连 (通过 Next.js API 代理)
// ────────────────────────────────────────────────────

export function useJarvisVoiceAgent(
  setShowArmor: (v: boolean) => void,
  setViewMode?: (v: 'MACRO' | 'MICRO') => void,
  activated: boolean = true,
) {
  const [isThinking, setIsThinking] = useState(false);

  useEffect(() => {
    if (!activated) return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'zh-CN';

    recognition.onresult = async (event: any) => {
      const idx = event.resultIndex;
      const text = event.results[idx][0].transcript.trim();
      console.log(`🎤 语音: "${text}"`);

      if (!text.includes('贾维斯') && !text.toLowerCase().includes('jarvis')) return;

      setIsThinking(true);
      jarvisAudio.playAmbient();

      try {
        const res = await fetch('/api/deepseek', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'deepseek-chat',
            messages: [
              {
                role: 'system',
                content: `你是钢铁侠AI管家贾维斯，以优雅英伦腔回答。
你拥有操控前端控制台的权限。请根据用户意图，在回复末尾追加 [COMMAND:指令名]。
指令：
- 看战甲/穿战甲/打开作战面板 → [COMMAND:OPEN_ARMOR]
- 收起/关闭战甲 → [COMMAND:CLOSE_ARMOR]
- 看城市/微观地图 → [COMMAND:SHOW_CITY]
- 看地球/宏观视角/返回 → [COMMAND:SHOW_EARTH]
例：用户说"贾维斯，把战甲调出来"
回复："好的先生，马克85战甲已准备就绪。[COMMAND:OPEN_ARMOR]"`,
              },
              { role: 'user', content: text },
            ],
            temperature: 0.5,
            max_tokens: 256,
          }),
        });

        const data = await res.json();
        const rawReply = data?.choices?.[0]?.message?.content || '';
        let cleanReply = rawReply;
        let action = '';

        const m = rawReply.match(/\[COMMAND:(\w+)\]/);
        if (m) {
          action = m[1];
          cleanReply = rawReply.replace(/\[COMMAND:\w+\]/, '').trim();
        }

        jarvisAudio.speak(cleanReply);

        if (action === 'OPEN_ARMOR') setShowArmor(true);
        else if (action === 'CLOSE_ARMOR') setShowArmor(false);
        else if (action === 'SHOW_CITY') setViewMode?.('MICRO');
        else if (action === 'SHOW_EARTH') setViewMode?.('MACRO');

      } catch {
        jarvisAudio.speak('Sir, my connection to the server mainframe was interrupted.');
      } finally {
        setIsThinking(false);
      }
    };

    recognition.onend = () => {
      try { recognition.start(); } catch { /* ignore */ }
    };

    recognition.start();
    return () => { try { recognition.stop(); } catch { /* ignore */ } };
  }, [setShowArmor, setViewMode]);

  return { isThinking };
}
