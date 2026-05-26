/**
 * Jarvis Agent Worker
 *
 * Standalone Node.js service that polls commands.json for pending
 * agent_task commands and forwards them to Claude Code CLI.
 *
 * Usage: node agent-worker.js
 *
 * Or as a Windows scheduled task / startup script.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const COMMANDS_FILE = path.join(__dirname, '.jarvis-commands', 'commands.json');
const POLL_INTERVAL = 5000; // 5 seconds
const MAX_RUNTIME = 120000; // 2 minutes per task

// ────────────────────────────────────────────────────
// Read / write commands
// ────────────────────────────────────────────────────

function readCommands() {
  try {
    if (!fs.existsSync(COMMANDS_FILE)) return [];
    return JSON.parse(fs.readFileSync(COMMANDS_FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function writeCommands(commands) {
  const dir = path.dirname(COMMANDS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(COMMANDS_FILE, JSON.stringify(commands, null, 2));
}

// ────────────────────────────────────────────────────
// Claude Code executor
// ────────────────────────────────────────────────────

/**
 * Execute a task via Claude Code CLI.
 * Uses --print mode for non-interactive execution.
 */
function runClaudeTask(taskDescription) {
  console.log(`\n[Jarvis Agent] Running Claude Code for task: "${taskDescription.substring(0, 80)}..."`);

  try {
    const result = execSync(
      `claude --print "${taskDescription.replace(/"/g, '\\"')}"`,
      {
        timeout: MAX_RUNTIME,
        maxBuffer: 10 * 1024 * 1024, // 10MB
        windowsHide: true,
        shell: 'cmd.exe',
      }
    );

    const output = result.toString().trim();
    console.log(`[Jarvis Agent] Claude Code completed. Output: ${output.substring(0, 200)}...`);
    return { success: true, output };
  } catch (err) {
    const errorMsg = err.stderr?.toString().trim() || err.message || 'Unknown error';
    console.error(`[Jarvis Agent] Claude Code failed: ${errorMsg.substring(0, 200)}`);
    return { success: false, output: errorMsg };
  }
}

// ────────────────────────────────────────────────────
// Process pending commands
// ────────────────────────────────────────────────────

function processPendingCommands() {
  const commands = readCommands();
  const pending = commands.filter((c) => !c.processed && c.action === 'agent_task');

  if (pending.length === 0) return;

  console.log(`\n[Jarvis Agent] Found ${pending.length} pending agent task(s)...`);

  for (const entry of pending) {
    const task = entry.params?.task || entry.command;
    const result = runClaudeTask(task);

    // Update the command entry
    const idx = commands.findIndex((c) => c.id === entry.id);
    if (idx !== -1) {
      commands[idx].processed = true;
      commands[idx].result = result.success
        ? `✅ Claude Code 完成: ${result.output.substring(0, 500)}`
        : `❌ Claude Code 失败: ${result.output.substring(0, 500)}`;
      commands[idx].resultTimestamp = Date.now();
    }
  }

  writeCommands(commands);
  console.log(`[Jarvis Agent] Processed ${pending.length} task(s).`);
}

// ────────────────────────────────────────────────────
// Main loop
// ────────────────────────────────────────────────────

console.log('╔═══════════════════════════════════════════╗');
console.log('║     J.A.R.V.I.S. Agent Worker v1.0       ║');
console.log('║     Polling for Claude Code tasks...      ║');
console.log('╚═══════════════════════════════════════════╝');
console.log(`  Commands file: ${COMMANDS_FILE}`);
console.log(`  Poll interval: ${POLL_INTERVAL / 1000}s`);
console.log(`  Max runtime:   ${MAX_RUNTIME / 1000}s\n`);

// Initial run
processPendingCommands();

// Continuous polling
setInterval(processPendingCommands, POLL_INTERVAL);

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[Jarvis Agent] Shutting down...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n[Jarvis Agent] Shutting down...');
  process.exit(0);
});
