import { NextResponse } from 'next/server';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import {
  openApp,
  playSongOnNetEase,
  sendWechatMessage,
  openUrl,
  runAgentTask,
  getAvailableApps,
} from '../../../lib/command-executor';

const COMMANDS_DIR = join(process.cwd(), '.jarvis-commands');
const COMMANDS_FILE = join(COMMANDS_DIR, 'commands.json');

// ────────────────────────────────────────────────────
// Command persistence
// ────────────────────────────────────────────────────

interface CommandEntry {
  id: number;
  command: string;
  action: string;
  params: Record<string, string>;
  timestamp: number;
  processed: boolean;
  result?: string;
}

function readCommands(): CommandEntry[] {
  try {
    if (!existsSync(COMMANDS_FILE)) return [];
    const raw = readFileSync(COMMANDS_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeCommands(commands: CommandEntry[]): void {
  if (!existsSync(COMMANDS_DIR)) {
    mkdirSync(COMMANDS_DIR, { recursive: true });
  }
  writeFileSync(COMMANDS_FILE, JSON.stringify(commands, null, 2));
}

function saveCommand(command: string, action: string, params: Record<string, string>, result?: string): number {
  const commands = readCommands();
  const id = commands.length > 0 ? Math.max(...commands.map((c) => c.id)) + 1 : 1;
  commands.push({ id, command, action, params, timestamp: Date.now(), processed: !!result, result });
  const trimmed = commands.slice(-20);
  writeCommands(trimmed);
  return id;
}

// ────────────────────────────────────────────────────
// Command handler
// ────────────────────────────────────────────────────

async function handleCommand(body: {
  command: string;
  action: string;
  params: Record<string, string>;
}): Promise<{ response: string; id: number }> {
  const { command, action, params = {} } = body;

  let response: string;

  switch (action) {
    case 'open_app': {
      const appName = params.app || params.name || command;
      response = await openApp(appName);
      break;
    }

    case 'play_song': {
      const song = params.song || params.name || '';
      if (song) {
        response = await playSongOnNetEase(song);
      } else {
        response = await openUrl('https://music.163.com');
      }
      break;
    }

    case 'send_wechat': {
      const contact = params.contact || '';
      const message = params.message || '';
      response = await sendWechatMessage(contact, message);
      break;
    }

    case 'open_url': {
      const url = params.url || '';
      response = url ? await openUrl(url) : '请提供要打开的链接。';
      break;
    }

    case 'agent_task': {
      const task = params.task || command;
      response = await runAgentTask(task);
      break;
    }

    default: {
      response = `收到指令：${command}`;
      break;
    }
  }

  const id = saveCommand(command, action, params, response);
  return { response, id };
}

// ────────────────────────────────────────────────────
// Routes
// ────────────────────────────────────────────────────

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { command, action, params = {} } = body;

    if (!command && !action) {
      return NextResponse.json({ error: 'missing command or action' }, { status: 400 });
    }

    const result = await handleCommand({ command: command || '', action: action || 'unknown', params });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const type = url.searchParams.get('type');

  if (type === 'apps') {
    return NextResponse.json({ apps: getAvailableApps() });
  }

  if (type === 'pending') {
    const commands = readCommands();
    const pending = commands.filter((c) => !c.processed);
    return NextResponse.json({ pending, total: commands.length });
  }

  const commands = readCommands();
  return NextResponse.json({ commands, total: commands.length });
}
