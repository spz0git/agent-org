#!/usr/bin/env node
// The owner's active minutes in an /org run.
//
// A hook logs each time the session hands back to the owner (Stop) and each time the owner replies
// (UserPromptSubmit). Each reply counts the smaller of the real gap since the hand-back and a
// ceiling: the words shown to the owner since their last reply at 250 a minute, plus the owner's
// words at 40 a minute, plus 2 minutes. A run reports the active total and the raw elapsed time.
//
// The hook does nothing (no file, no output) unless `start` marked this chat's session as being in
// a run. It never blocks a turn and never prints: UserPromptSubmit output would reach the model.
//
//   minutes.mjs start <slug> <session-id>
//   minutes.mjs status
//   minutes.mjs stop <slug> [--json]
//   minutes.mjs hook            (from hooks/hooks.json; reads the hook's JSON on stdin)
//
// Files, under ~/.claude/agent-org/runs/ (AGENT_ORG_HOME overrides the folder):
//   <repo>-<hash>-<slug>.jsonl   the run's events: start, handback, reply, stop
//   active/<session-id>.json     the marker: this session is in that run
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHOWN_WPM = 250;
export const OWNER_WPM = 40;
export const SLACK_MIN = 2;

const home = () => process.env.AGENT_ORG_HOME || join(homedir(), '.claude', 'agent-org');
const runsDir = () => join(home(), 'runs');
const activeDir = () => join(runsDir(), 'active');
const now = () => Number(process.env.AGENT_ORG_NOW) || Date.now();
const words = (s) => String(s ?? '').split(/\s+/).filter(Boolean).length;
const safeId = (s) => /^[A-Za-z0-9_-]{1,128}$/.test(String(s ?? ''));

function projectDir() {
  if (process.env.CLAUDE_PROJECT_DIR) return resolve(process.env.CLAUDE_PROJECT_DIR);
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}

function projectPrefix(project) {
  const hash = createHash('sha1').update(project).digest('hex').slice(0, 8);
  return `${basename(project).toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'repo'}-${hash}-`;
}

const runFile = (key) => join(runsDir(), `${key}.jsonl`);

function readEvents(key) {
  const f = runFile(key);
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}

/** Totals from a run's events. Pure: the tests call it directly. */
export function totals(events, until) {
  let active = 0;
  let elapsed = 0;
  let replies = 0;
  let shown = 0;
  let lastHandback = null;
  let sittingStart = null;
  let lastT = null;
  const close = (t) => { if (sittingStart !== null && t !== null) elapsed += Math.max(0, t - sittingStart); };
  for (const ev of events) {
    if (ev.e === 'start') {
      close(lastT);
      sittingStart = ev.t;
      shown = 0;
      lastHandback = null;
    } else if (ev.e === 'handback') {
      shown += ev.words || 0;
      lastHandback = ev.t;
    } else if (ev.e === 'reply') {
      if (lastHandback !== null) {
        const gap = Math.max(0, (ev.t - lastHandback) / 60000);
        const ceiling = shown / SHOWN_WPM + (ev.words || 0) / OWNER_WPM + SLACK_MIN;
        active += Math.min(gap, ceiling);
        replies++;
      }
      shown = 0;
      lastHandback = null;
    } else if (ev.e === 'stop') {
      close(ev.t);
      sittingStart = null;
    }
    lastT = ev.t;
  }
  if (sittingStart !== null) close(until ?? lastT);
  return { activeMin: active, elapsedMin: elapsed / 60000, replies };
}

export function fmt(min) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

const isStopped = (events) => {
  const last = [...events].reverse().find((e) => e.e === 'start' || e.e === 'stop');
  return !last || last.e === 'stop';
};

function runsOfProject(project) {
  const prefix = projectPrefix(project);
  if (!existsSync(runsDir())) return [];
  return readdirSync(runsDir()).filter((f) => f.startsWith(prefix) && f.endsWith('.jsonl')).map((f) => f.slice(0, -'.jsonl'.length));
}

function clearMarkers(key) {
  if (!existsSync(activeDir())) return;
  for (const f of readdirSync(activeDir())) {
    try {
      const m = JSON.parse(readFileSync(join(activeDir(), f), 'utf8'));
      if (m.key === key) rmSync(join(activeDir(), f), { force: true });
    } catch { /* a broken marker is left alone */ }
  }
}

function start(slug, session) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? '')) return ['usage: minutes.mjs start <slug> <session-id> (slug: lowercase, digits, hyphens)', 1];
  if (!safeId(session)) return ["No session id, so the timer cannot tell this chat from others. Your active minutes will not be counted in this run.", 1];
  const project = projectDir();
  const key = projectPrefix(project) + slug;
  clearMarkers(key); // a run continued in a new chat moves its marker here
  mkdirSync(activeDir(), { recursive: true });
  const t = now();
  writeFileSync(join(activeDir(), `${session}.json`), JSON.stringify({ key, slug, project, t }) + '\n');
  appendFileSync(runFile(key), JSON.stringify({ e: 'start', t, slug, project, session }) + '\n');
  const before = totals(readEvents(key).slice(0, -1));
  const so = before.replies ? ` So far: ${fmt(before.activeMin)} active.` : '';
  return [`Counting your active minutes for ${slug} in this chat.${so}`, 0];
}

function status() {
  const project = projectDir();
  const open = runsOfProject(project).map((key) => ({ key, ev: readEvents(key) })).filter((r) => r.ev.length && !isStopped(r.ev));
  if (!open.length) return ['No active /org run in this repo.', 0];
  return [open.map(({ ev }) => {
    const first = ev.find((e) => e.e === 'start');
    const t = totals(ev, now());
    return `Active run: ${first.slug}, started ${new Date(first.t).toISOString().slice(0, 16).replace('T', ' ')} UTC; so far ${fmt(t.activeMin)} active (${fmt(t.elapsedMin)} elapsed).`;
  }).join('\n'), 0];
}

function stop(slug, json) {
  if (!slug) return ['usage: minutes.mjs stop <slug> [--json]', 1];
  const key = projectPrefix(projectDir()) + slug;
  const ev = readEvents(key);
  if (!ev.length) return [`No run "${slug}" in this repo.`, 1];
  if (!isStopped(ev)) {
    const e = { e: 'stop', t: now() };
    appendFileSync(runFile(key), JSON.stringify(e) + '\n');
    ev.push(e);
  }
  clearMarkers(key);
  const t = totals(ev);
  if (json) return [JSON.stringify({ slug, activeMin: Math.round(t.activeMin * 10) / 10, elapsedMin: Math.round(t.elapsedMin * 10) / 10, replies: t.replies }), 0];
  return [`Your time: ${fmt(t.activeMin)} active (${fmt(t.elapsedMin)} elapsed), over ${t.replies} repl${t.replies === 1 ? 'y' : 'ies'}.`, 0];
}

/** A prompt that is not the owner typing: a background agent's report, another session's message. */
const NOT_OWNER = /^\s*<[A-Za-z][\w-]*[\s>]/;

/** The hook: records a hand-back or a reply when this session is in a run; otherwise nothing. */
export function hook(input) {
  let h;
  try { h = JSON.parse(input); } catch { return; }
  if (!h || !safeId(h.session_id) || h.agent_id) return;
  const marker = join(activeDir(), `${h.session_id}.json`);
  if (!existsSync(marker)) return;
  let m;
  try { m = JSON.parse(readFileSync(marker, 'utf8')); } catch { return; }
  if (!m || typeof m.key !== 'string' || !existsSync(runFile(m.key))) return;
  let ev = null;
  if (h.hook_event_name === 'Stop') ev = { e: 'handback', t: now(), words: words(h.last_assistant_message) };
  else if (h.hook_event_name === 'UserPromptSubmit' && typeof h.prompt === 'string' && !NOT_OWNER.test(h.prompt)) ev = { e: 'reply', t: now(), words: words(h.prompt) };
  if (ev) appendFileSync(runFile(m.key), JSON.stringify(ev) + '\n');
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'hook') {
    try { hook(await readStdin()); } catch { /* the owner's turn never fails on the timer */ }
    return 0;
  }
  const args = rest.filter((a) => !a.startsWith('--'));
  let out;
  if (cmd === 'start') out = start(args[0], args[1]);
  else if (cmd === 'status') out = status();
  else if (cmd === 'stop') out = stop(args[0], rest.includes('--json'));
  else out = ['usage: minutes.mjs start <slug> <session-id> | status | stop <slug> [--json] | hook', 2];
  process.stdout.write(out[0] + '\n');
  return out[1];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const isHook = process.argv[2] === 'hook';
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (err) => {
      if (!isHook) process.stdout.write(`minutes.mjs: ${err.message}\n`);
      process.exitCode = isHook ? 0 : 2;
    },
  );
}
