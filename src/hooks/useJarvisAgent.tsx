'use client';

import { useEffect, useRef, useCallback } from 'react';

// ────────────────────────────────────────────────────
// 轮询 /jarvis_command.json，接收外部 AI Agent 指令
// Claude Code / DeepSeek 可写入该文件控制面板
// ────────────────────────────────────────────────────

export interface AgentCommand {
  action: string;
  reply?: string;
  executed?: boolean;
}

type CommandHandler = (action: string) => void;

export function useJarvisAgent(onCommand: CommandHandler) {
  const lastPoll = useRef(0);
  const handlerRef = useRef(onCommand);
  handlerRef.current = onCommand;

  useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch(`/jarvis_command.json?t=${Date.now()}`);
        if (!res.ok) return;
        const data: AgentCommand = await res.json();
        if (data && data.executed === false) {
          handlerRef.current(data.action);
          // 标记已执行（可选：写入回文件需要 POST API）
        }
      } catch {
        // 文件不存在或无法访问 — 静默
      }
    };

    poll(); // 立即执行一次
    const interval = setInterval(poll, 500);
    return () => clearInterval(interval);
  }, []);
}

/** Agent 状态指示灯组件 */
export const AgentStatusDot: React.FC = () => {
  return (
    <div
      className="fixed z-[70] flex items-center gap-2 font-mono text-[9px] tracking-[0.1em] select-none"
      style={{ right: 40, top: 30, color: '#00ffcc' }}
    >
      <span
        className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
        style={{ boxShadow: '0 0 6px rgba(0, 255, 204, 0.6)' }}
      />
      AI_AGENT: LINKED
    </div>
  );
};
