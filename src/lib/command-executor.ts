/**
 * Jarvis Command Executor
 *
 * Server-side command execution engine.
 * Runs inside Next.js API routes using Node.js child_process.
 */

import { exec, execSync } from 'child_process';
import { existsSync } from 'fs';
import { promisify } from 'util';

const execAsync = promisify(exec);

// ────────────────────────────────────────────────────
// Known app registry
// ────────────────────────────────────────────────────

interface AppEntry {
  name: string;
  path: string;
  aliases: string[];
}

const APP_REGISTRY: AppEntry[] = [
  {
    name: '微信',
    path: 'C:\\Program Files\\Tencent\\Weixin\\Weixin.exe',
    aliases: ['微信', 'wechat', 'weixin', 'vx', 'wx'],
  },
  {
    name: '网易云音乐',
    path: 'C:\\Program Files\\网易云音乐PC版\\cloudmusic.exe',
    aliases: ['网易云', '网易云音乐', '云音乐', 'cloudmusic', 'netease', 'music'],
  },
  {
    name: '浏览器',
    path: 'start',
    aliases: ['浏览器', 'chrome', 'edge', 'browser'],
  },
  {
    name: 'Claude Code',
    path: 'claude',
    aliases: ['claude', 'claude code', 'agent'],
  },
];

// ────────────────────────────────────────────────────
// App launcher
// ────────────────────────────────────────────────────

export function findApp(input: string): AppEntry | null {
  const lower = input.toLowerCase().trim();
  for (const app of APP_REGISTRY) {
    if (app.aliases.some((a) => lower.includes(a))) return app;
  }
  return null;
}

export async function openApp(appNameOrAlias: string): Promise<string> {
  const app = findApp(appNameOrAlias);
  if (!app) {
    // Try as a raw start command
    try {
      await execAsync(`start "" "${appNameOrAlias}"`, { shell: 'cmd.exe' });
      return `已尝试打开 ${appNameOrAlias}`;
    } catch {
      return `未找到应用: ${appNameOrAlias}`;
    }
  }

  try {
    if (app.name === '浏览器') {
      // Just open browser — caller should provide URL
      await execAsync('start ""', { shell: 'cmd.exe' });
    } else if (app.name === 'Claude Code') {
      // Claude Code is a CLI tool, not a windowed app
      return 'Claude Code 已就绪，请使用 agent 任务模式。';
    } else {
      await execAsync(`start "" "${app.path}"`, { shell: 'cmd.exe' });
    }
    return `正在启动 ${app.name}...`;
  } catch (err) {
    return `启动 ${app.name} 失败: ${String(err)}`;
  }
}

// ────────────────────────────────────────────────────
// NetEase Cloud Music — search & play
// ────────────────────────────────────────────────────

export async function playSongOnNetEase(songName: string): Promise<string> {
  try {
    // Open cloudmusic with search URL in browser as fallback
    const searchUrl = `https://music.163.com/#/search/m/?s=${encodeURIComponent(songName)}`;
    await execAsync(`start "" "${searchUrl}"`, { shell: 'cmd.exe' });
    return `正在网易云音乐搜索「${songName}」`;
  } catch (err) {
    return `搜索歌曲失败: ${String(err)}`;
  }
}

// ────────────────────────────────────────────────────
// WeChat — open contact chat
// ────────────────────────────────────────────────────

export async function sendWechatMessage(
  contact: string,
  message: string
): Promise<string> {
  try {
    // 1) Launch WeChat if not running
    const wechatPath = 'C:\\Program Files\\Tencent\\Weixin\\Weixin.exe';
    if (existsSync(wechatPath)) {
      exec(`start "" "${wechatPath}"`, { shell: 'cmd.exe' });
    }

    // 2) Try weixin:// URI scheme to open chat
    await execAsync(`start "" "weixin://"`, { shell: 'cmd.exe' });

    // 3) Return instructions
    return `已打开微信。请在微信中搜索「${contact}」并发送消息：「${message}」`;
  } catch (err) {
    return `打开微信失败: ${String(err)}`;
  }
}

// ────────────────────────────────────────────────────
// Open URL in browser
// ────────────────────────────────────────────────────

export async function openUrl(url: string): Promise<string> {
  try {
    await execAsync(`start "" "${url}"`, { shell: 'cmd.exe' });
    return `正在打开链接`;
  } catch (err) {
    return `打开链接失败: ${String(err)}`;
  }
}

// ────────────────────────────────────────────────────
// Agent task — relay to Claude Code
// ────────────────────────────────────────────────────

export async function runAgentTask(taskDescription: string): Promise<string> {
  try {
    // Escape double quotes for shell
    const escaped = taskDescription.replace(/"/g, '\\"');

    // Run claude in background (non-blocking) so the API route returns fast
    exec(
      `start /B claude --print "${escaped}"`,
      { shell: 'cmd.exe', windowsHide: true },
      (err) => {
        if (err) {
          console.error('[Jarvis Agent] Claude Code error:', err.message);
        }
      }
    );

    return `已将任务转交给 Claude Code 处理。正在执行：「${taskDescription}」`;
  } catch (err) {
    return `启动 Claude Code 失败: ${String(err)}`;
  }
}

// ────────────────────────────────────────────────────
// Get available apps list
// ────────────────────────────────────────────────────

export function getAvailableApps(): { name: string; aliases: string[] }[] {
  return APP_REGISTRY.map(({ name, aliases }) => ({ name, aliases }));
}
