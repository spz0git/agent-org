#!/usr/bin/env node
// The specialist library in three layers, most specific first:
//   repo      <project>/.claude/orgs/ (orgs), .claude/orgs/jobs/, .claude/orgs/lenses/
//   personal  ~/.claude/agent-org/{orgs,jobs,lenses}/ (AGENT_ORG_HOME overrides; never touched by
//             plugin updates)
//   plugin    <plugin>/library/{jobs,lenses}/ (the shipped library)
// On a clash of ids the more specific layer wins. Agent Org org files (with `agents:` and `teams:`)
// load as they are: job titles and descriptions word for word, engine settings ignored; what the
// method adds to them lives under `method:`.
//
//   library.mjs orgs | specialists | lenses
//   library.mjs show job|lens <id>
//   library.mjs org <name> [--json]
//   library.mjs save-job|save-lens <file> [--replace]
//   library.mjs save-org <file> [--repo] [--replace]
//   library.mjs import <folder or file>...
//   library.mjs decline-import
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './lib/yaml.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const pluginRoot = resolve(here, '..');

export function personalHome() {
  return process.env.AGENT_ORG_HOME || join(homedir(), '.claude', 'agent-org');
}

export function projectDir() {
  if (process.env.CLAUDE_PROJECT_DIR) return resolve(process.env.CLAUDE_PROJECT_DIR);
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}

/** The layers, most specific first. */
export function layers() {
  const home = personalHome();
  const repo = join(projectDir(), '.claude', 'orgs');
  return [
    { name: 'repo', jobs: join(repo, 'jobs'), lenses: join(repo, 'lenses'), orgs: repo },
    { name: 'personal', jobs: join(home, 'jobs'), lenses: join(home, 'lenses'), orgs: join(home, 'orgs') },
    { name: 'plugin', jobs: join(pluginRoot, 'library', 'jobs'), lenses: join(pluginRoot, 'library', 'lenses'), orgs: null },
  ];
}

const RESERVED = new Set(['owner', 'coordinator', 'all', 'everyone']);
const ID = /^[a-z][a-z0-9-]*$/;
const LEVEL_WORDS = /\b(staff|principal|senior|junior)\b/i;
const PARTS = [
  ['what the field owns', /^You own\b/],
  ['what it answers for', /\bYou answer for\b/],
  ['what it hands to other fields', /\bYou hand\b/],
  ['what it needs from them', /\byou need\b/],
  ['what it refuses to ship', /\bRefuse to\b/],
  ['what done means', /\bDone means\b/],
];
const SEAT_PHRASES = [/\bassign/i, /\bdelegat/i, /\bescalat/i, /\byour (team|lead|reports|members|people)\b/i, /\breview (your|their|the team|others|members)/i];

const words = (s) => String(s ?? '').split(/\s+/).filter(Boolean).length;
const yamlFiles = (dir) => (dir && existsSync(dir) ? readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => join(dir, f)) : []);
export const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function readYaml(file) {
  return parseYaml(readFileSync(file, 'utf8'));
}

function tilde(p) {
  const h = homedir();
  return p.startsWith(h + sep) ? '~' + p.slice(h.length) : p;
}

/** Every specialty (kind 'jobs') or lens (kind 'lenses'), merged across layers: id -> entry. */
export function entries(kind) {
  const out = new Map();
  for (const layer of [...layers()].reverse()) {
    for (const file of yamlFiles(layer[kind])) {
      let d;
      try { d = readYaml(file); } catch { continue; }
      if (!d || typeof d !== 'object') continue;
      const id = typeof d.id === 'string' ? d.id : basename(file).replace(/\.ya?ml$/, '');
      const prev = out.get(id);
      out.set(id, { id, title: d.title ?? id, summary: d.summary ?? '', description: d.description ?? '', source: layer.name, file, over: prev ? [prev.source, ...prev.over] : [] });
    }
  }
  return out;
}

function listLines(kind, noun) {
  const all = [...entries(kind).values()].sort((a, b) => a.id.localeCompare(b.id));
  const counts = { plugin: 0, personal: 0, repo: 0 };
  for (const e of all) counts[e.source]++;
  const w = Math.max(0, ...all.map((e) => e.id.length));
  const lines = [`${all.length} ${noun} (plugin ${counts.plugin}, yours ${counts.personal}, this repo ${counts.repo}).`];
  for (const e of all) {
    const mark = e.source === 'plugin' ? '' : `  [${e.source === 'personal' ? 'yours' : 'this repo'}${e.over.length ? `, over ${e.over[0] === 'personal' ? 'yours' : e.over[0]}` : ''}]`;
    lines.push(`${e.id.padEnd(w)}  ${e.title}: ${e.summary}${mark}`);
  }
  return lines;
}

/** Resolves a specialty or lens reference: an id, or {title, description} written in the org. */
function resolveRef(ref, map, what, problems) {
  if (ref === undefined || ref === null) return null;
  if (typeof ref === 'string') {
    const e = map.get(ref);
    if (!e) { problems.push(`${what}: no ${what.includes('lens') ? 'lens' : 'specialty'} with id "${ref}"`); return null; }
    return { id: e.id, title: e.title, description: e.description, source: e.source };
  }
  if (typeof ref === 'object' && typeof ref.description === 'string') return { id: ref.id ?? null, title: ref.title ?? '(untitled)', description: ref.description, source: 'org' };
  problems.push(`${what}: expected an id or {title, description}`);
  return null;
}

const isAgentOrg = (d) => d && typeof d === 'object' && Array.isArray(d.agents) && Array.isArray(d.teams);

/** An Agent Org agent's specialty: its job word for word, else its instructions file's text. */
function agentSpecialty(agent, orgFile, problems) {
  if (agent.job && typeof agent.job.description === 'string') return { id: null, title: agent.job.title ?? agent.id, description: agent.job.description, source: 'org' };
  const f = agent.instructions && agent.instructions.file;
  if (typeof f === 'string') {
    const p = resolve(dirname(orgFile), f);
    if (existsSync(p)) return { id: null, title: agent.id, description: readFileSync(p, 'utf8').trim(), source: 'org' };
    problems.push(`${agent.id}: instructions file ${f} not found`);
  } else if (agent.instructions && typeof agent.instructions.text === 'string') {
    return { id: null, title: agent.id, description: agent.instructions.text.trim(), source: 'org' };
  }
  return null;
}

/** Turns an org file (either format) into one shape: chief, leads, QA, the builders' default. */
export function resolveOrg(file, data, source) {
  const jobs = entries('jobs');
  const lenses = entries('lenses');
  const problems = [];
  const org = { name: '', file, source, format: 'native', summary: '', chief: { lens: null, specialty: null }, leads: [], qa: null, builders: 'a', problems };
  if (!data || typeof data !== 'object') { problems.push('not a YAML map'); return org; }
  const method = data.method && typeof data.method === 'object' ? data.method : {};
  if (isAgentOrg(data)) {
    org.format = 'agent-org';
    org.name = String(data.name ?? basename(file).replace(/\.ya?ml$/, ''));
    const byId = new Map(data.agents.map((a) => [a.id, a]));
    const peer = data.peer ? byId.get(data.peer) : null;
    org.chief.lens = resolveRef(data.peerLens, lenses, 'peerLens', problems);
    if (peer) org.chief.specialty = agentSpecialty(peer, file, problems);
    const adjust = method.adjust && typeof method.adjust === 'object' ? method.adjust : {};
    for (const team of data.teams) {
      if (!team || !team.lead || team.lead === data.peer) continue;
      const lead = byId.get(team.lead);
      if (!lead) { problems.push(`team ${team.id}: lead ${team.lead} is not an agent`); continue; }
      const name = team.name ?? team.id;
      const mission = typeof team.mission === 'string' && !/^fill in/i.test(team.mission.trim()) ? team.mission.trim() : '';
      const member = data.agents.find((a) => a.id !== lead.id && (a.reportsTo === lead.id || (a.team === team.id && a.reportsTo == null)) && a.id !== data.peer);
      org.leads.push({
        id: lead.id,
        area: mission ? `${name}: ${mission}` : name,
        specialty: agentSpecialty(lead, file, problems),
        builder: member ? agentSpecialty(member, file, problems) : null,
        adjust: Array.isArray(adjust[lead.id]) ? adjust[lead.id].map(String) : [],
      });
    }
    org.qa = resolveRef(method.qa, jobs, 'method.qa', problems);
    org.builders = method.builders ?? 'a';
  } else {
    org.name = String(data.name ?? basename(file).replace(/\.ya?ml$/, ''));
    org.summary = String(data.summary ?? '');
    const chief = data.chief && typeof data.chief === 'object' ? data.chief : {};
    org.chief.lens = resolveRef(chief.lens, lenses, 'chief.lens', problems);
    org.chief.specialty = resolveRef(chief.specialty, jobs, 'chief.specialty', problems);
    if (!Array.isArray(data.leads) || data.leads.length === 0) problems.push('leads: at least one lead is needed');
    const seen = new Set();
    for (const [k, l] of (Array.isArray(data.leads) ? data.leads : []).entries()) {
      if (!l || typeof l !== 'object') { problems.push(`leads[${k}]: expected a map`); continue; }
      const id = String(l.id ?? '');
      if (!ID.test(id) || RESERVED.has(id)) problems.push(`leads[${k}].id: "${id}" must be short, lowercase, with hyphens, and not owner, coordinator, all or everyone`);
      if (seen.has(id)) problems.push(`leads[${k}].id: "${id}" is used twice`);
      seen.add(id);
      org.leads.push({
        id,
        area: String(l.area ?? ''),
        specialty: resolveRef(l.specialty, jobs, `leads[${k}].specialty`, problems),
        builder: resolveRef(l.builder, jobs, `leads[${k}].builder`, problems),
        adjust: Array.isArray(l.adjust) ? l.adjust.map(String) : [],
      });
      if (!l.area) problems.push(`leads[${k}].area: say what this lead sees or owns, in one line`);
      if (l.specialty === undefined) problems.push(`leads[${k}].specialty: missing`);
    }
    org.qa = resolveRef(data.qa ?? method.qa, jobs, 'qa', problems);
    if (data.qa === undefined && method.qa === undefined) problems.push('qa: missing (QA is always in the org)');
    org.builders = data.builders ?? method.builders ?? 'a';
  }
  if (!['a', 'b', 'c'].includes(org.builders)) { problems.push(`builders: "${org.builders}" must be a, b or c`); org.builders = 'a'; }
  return org;
}

/** Every saved org, repo first; on a clash of file names the repo's wins. */
export function savedOrgs() {
  const out = [];
  const seen = new Set();
  for (const layer of layers()) {
    for (const file of yamlFiles(layer.orgs)) {
      const stem = basename(file).replace(/\.ya?ml$/, '');
      if (seen.has(stem)) continue;
      seen.add(stem);
      let data;
      try { data = readYaml(file); } catch (err) { out.push({ stem, file, source: layer.name, error: err.message }); continue; }
      out.push({ stem, file, source: layer.name, org: resolveOrg(file, data, layer.name) });
    }
  }
  return out;
}

function orgLine(o) {
  const where = o.source === 'repo' ? 'this repo' : 'yours';
  if (o.error) return `${o.stem}  [${where}]  cannot be read: ${o.error}`;
  const org = o.org;
  const leads = org.leads.map((l) => l.area.split(':')[0]).join(', ') || 'no leads';
  const lens = org.chief.lens ? `lens ${org.chief.lens.title}` : 'no lens';
  const qa = org.qa ? `QA ${org.qa.title}` : 'QA not set';
  const kind = org.format === 'agent-org' ? ', Agent Org file' : '';
  return `${org.name}  [${where}${kind}]  ${lens}; leads: ${leads}; ${qa}`;
}

function orgsLines() {
  const all = savedOrgs();
  const lines = all.length ? [`${all.length} saved org${all.length === 1 ? '' : 's'}:`, ...all.map(orgLine)] : ['No saved orgs.'];
  const home = personalHome();
  const mine = all.filter((o) => o.source === 'personal').length;
  if (mine === 0 && !existsSync(join(home, '.import-offered'))) lines.push('Agent Org import: never offered.');
  return lines;
}

function findOrg(name) {
  const want = slugify(name);
  return savedOrgs().find((o) => o.stem === name || slugify(o.stem) === want || (o.org && slugify(o.org.name) === want));
}

function refText(label, r) {
  if (!r) return `${label}: not set\n`;
  return `${label}: ${r.title}${r.id ? ` (${r.id}, ${r.source === 'personal' ? 'yours' : r.source})` : ''}\n${r.description.trim()}\n`;
}

function orgText(org) {
  const out = [];
  out.push(`Org: ${org.name}  (${org.source === 'repo' ? 'this repo' : 'yours'}: ${tilde(org.file)}${org.format === 'agent-org' ? '; an Agent Org file, engine settings ignored' : ''})`);
  if (org.summary) out.push(org.summary);
  out.push(`Builders get, by default: ${org.builders}\n`);
  out.push('## ' + refText('Chief lens', org.chief.lens));
  out.push('## ' + refText('Chief specialty', org.chief.specialty));
  for (const l of org.leads) {
    out.push(`## Lead ${l.id}. Area: ${l.area}`);
    out.push(refText('Specialty', l.specialty).trimEnd());
    if (l.adjust.length) out.push('Adjust:\n' + l.adjust.map((a) => `- ${a}`).join('\n'));
    out.push(l.builder ? refText('Builder specialty', l.builder) : "Builder specialty: the lead's\n");
  }
  out.push('## ' + (org.qa ? refText('QA', org.qa) : `QA: not set. Propose one; record it as ${org.format === 'agent-org' ? 'method.qa' : 'qa'} in this file.\n`));
  if (org.problems.length) out.push('Problems:\n' + org.problems.map((p) => `- ${p}`).join('\n'));
  return out.join('\n');
}

/** Checks a specialty or lens file; returns { data, refusals, warnings }. */
export function checkEntry(kind, text) {
  const refusals = [];
  const warnings = [];
  let data;
  try { data = parseYaml(text); } catch (err) { return { data: null, refusals: [`not readable YAML: ${err.message}`], warnings }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { data: null, refusals: ['expected a YAML map with id, title, summary and description'], warnings };
  for (const f of ['id', 'title', 'summary', 'description']) if (typeof data[f] !== 'string' || !data[f].trim()) refusals.push(`${f}: missing`);
  if (typeof data.id === 'string' && (!ID.test(data.id) || RESERVED.has(data.id))) refusals.push(`id: "${data.id}" must be short, lowercase, with hyphens`);
  const extra = Object.keys(data).filter((k) => !['id', 'title', 'summary', 'description'].includes(k));
  if (extra.length) refusals.push(`unknown field(s): ${extra.join(', ')}`);
  if (typeof data.summary === 'string' && data.summary.length > 90) refusals.push(`summary: ${data.summary.length} characters; at most 90`);
  const d = typeof data.description === 'string' ? data.description : '';
  const n = words(d);
  if (LEVEL_WORDS.test(d) || LEVEL_WORDS.test(String(data.title ?? ''))) refusals.push('no level words (staff, principal, senior, junior): a specialty says what the field knows');
  if (kind === 'jobs') {
    if (n > 250) refusals.push(`description: ${n} words; at most 250 (the library keeps 120 to 200)`);
    else if (n > 200 || (n > 0 && n < 120)) warnings.push(`description: ${n} words; the library keeps 120 to 200`);
    for (const [what, re] of PARTS) if (d && !re.test(d)) warnings.push(`description does not say ${what} (the library's lines: You own / You answer for / You hand / you need / Refuse to / Done means)`);
    for (const re of SEAT_PHRASES) if (re.test(d)) warnings.push(`description has seat language (${re.source}); what an agent does comes from its role, not its specialty`);
  } else if (n > 120) {
    refusals.push(`description: ${n} words; a lens is at most 120`);
  }
  return { data, refusals, warnings };
}

function saveEntry(kind, file, replace) {
  const text = readFileSync(file, 'utf8');
  const { data, refusals, warnings } = checkEntry(kind, text);
  if (refusals.length) return { ok: false, lines: ['Not saved:', ...refusals.map((r) => `- ${r}`)] };
  const dir = join(personalHome(), kind);
  const target = join(dir, `${data.id}.yaml`);
  if (existsSync(target) && !replace) return { ok: false, lines: [`Not saved: ${tilde(target)} exists. Pass --replace to overwrite it.`] };
  mkdirSync(dir, { recursive: true });
  writeFileSync(target, text.endsWith('\n') ? text : text + '\n');
  const shipped = existsSync(join(pluginRoot, 'library', kind, `${data.id}.yaml`));
  return { ok: true, lines: [`Saved ${tilde(target)}.${shipped ? ` It wins over the plugin's ${data.id}.` : ''}`, ...warnings.map((w) => `Note: ${w}`)] };
}

function saveOrg(file, toRepo, replace) {
  const text = readFileSync(file, 'utf8');
  let data;
  try { data = parseYaml(text); } catch (err) { return { ok: false, lines: [`Not saved: not readable YAML: ${err.message}`] }; }
  const org = resolveOrg(resolve(file), data, toRepo ? 'repo' : 'personal');
  const blocking = org.problems.filter((p) => !(org.format === 'agent-org' && /instructions file/.test(p)));
  if (blocking.length) return { ok: false, lines: ['Not saved:', ...blocking.map((p) => `- ${p}`)] };
  const dir = toRepo ? join(projectDir(), '.claude', 'orgs') : join(personalHome(), 'orgs');
  const target = join(dir, `${slugify(org.name) || basename(file).replace(/\.ya?ml$/, '')}.yaml`);
  if (resolve(target) !== resolve(file) && existsSync(target) && !replace) return { ok: false, lines: [`Not saved: ${tilde(target)} exists. Pass --replace to overwrite it.`] };
  mkdirSync(dir, { recursive: true });
  if (resolve(target) !== resolve(file)) writeFileSync(target, text.endsWith('\n') ? text : text + '\n');
  return { ok: true, lines: [`Saved ${tilde(target)}.`] };
}

/** Copies Agent Org org files, as they are, into the personal library; never overwrites. */
export function importOrgs(paths) {
  const home = personalHome();
  const dest = join(home, 'orgs');
  const lines = [];
  const files = [];
  for (const p of paths) {
    const abs = resolve(p);
    if (!existsSync(abs)) { lines.push(`Skipped ${p}: not found.`); continue; }
    if (statSync(abs).isDirectory()) files.push(...yamlFiles(abs));
    else files.push(abs);
  }
  let copied = 0;
  for (const f of files) {
    let data;
    try { data = readYaml(f); } catch (err) { lines.push(`Skipped ${basename(f)}: not readable (${err.message}).`); continue; }
    if (!isAgentOrg(data)) { lines.push(`Skipped ${basename(f)}: not an Agent Org org file (no agents and teams).`); continue; }
    const target = join(dest, basename(f));
    if (existsSync(target)) { lines.push(`Skipped ${basename(f)}: ${tilde(target)} is already there.`); continue; }
    mkdirSync(dest, { recursive: true });
    copyFileSync(f, target);
    const extra = [];
    for (const a of data.agents) {
      const rel = a && a.instructions && typeof a.instructions.file === 'string' ? a.instructions.file : null;
      if (!rel) continue;
      const from = resolve(dirname(f), rel);
      const to = resolve(dest, rel);
      if (!to.startsWith(dest + sep) || !existsSync(from) || existsSync(to)) continue;
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
      extra.push(relative(dest, to));
    }
    const org = resolveOrg(target, data, 'personal');
    lines.push(`Imported ${basename(f)}: ${org.name}, ${org.leads.length} lead${org.leads.length === 1 ? '' : 's'}${org.chief.lens ? `, lens ${org.chief.lens.title}` : ''}${extra.length ? `, with ${extra.join(', ')}` : ''}.`);
    copied++;
  }
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, '.import-offered'), `imported ${new Date().toISOString()}\n`);
  lines.push(`${copied} imported into ${tilde(dest)}. QA is not in Agent Org files: it is picked when an org is first used.`);
  return lines;
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const args = rest.filter((a) => !a.startsWith('--'));
  const say = (lines) => { process.stdout.write(lines.join('\n') + '\n'); return 0; };
  const refuse = (lines) => { process.stdout.write(lines.join('\n') + '\n'); return 1; };
  switch (cmd) {
    case 'orgs': return say(orgsLines());
    case 'specialists': return say(listLines('jobs', 'specialties'));
    case 'lenses': return say(listLines('lenses', 'lenses'));
    case 'show': {
      const kind = args[0] === 'lens' ? 'lenses' : args[0] === 'job' ? 'jobs' : null;
      if (!kind || !args[1]) return refuse(['usage: library.mjs show job|lens <id>']);
      const e = entries(kind).get(args[1]);
      if (!e) return refuse([`No ${args[0]} with id "${args[1]}". Run: library.mjs ${kind === 'jobs' ? 'specialists' : 'lenses'}`]);
      return say([`${e.title} (${e.id}, ${e.source === 'personal' ? 'yours' : e.source}: ${tilde(e.file)})`, e.summary, '', e.description.trim()]);
    }
    case 'org': {
      if (!args[0]) return refuse(['usage: library.mjs org <name>']);
      const o = findOrg(args.join(' '));
      if (!o) return refuse([`No saved org "${args.join(' ')}".`, ...orgsLines()]);
      if (o.error) return refuse([`${tilde(o.file)} cannot be read: ${o.error}`]);
      if (flags.has('--json')) return say([JSON.stringify(o.org, null, 2)]);
      return say([orgText(o.org)]);
    }
    case 'save-job':
    case 'save-lens': {
      if (!args[0]) return refuse([`usage: library.mjs ${cmd} <file> [--replace]`]);
      const r = saveEntry(cmd === 'save-job' ? 'jobs' : 'lenses', args[0], flags.has('--replace'));
      return r.ok ? say(r.lines) : refuse(r.lines);
    }
    case 'save-org': {
      if (!args[0]) return refuse(['usage: library.mjs save-org <file> [--repo] [--replace]']);
      const r = saveOrg(args[0], flags.has('--repo'), flags.has('--replace'));
      return r.ok ? say(r.lines) : refuse(r.lines);
    }
    case 'import':
      if (!args.length) return refuse(['usage: library.mjs import <folder or file>...']);
      return say(importOrgs(args));
    case 'decline-import':
      mkdirSync(personalHome(), { recursive: true });
      writeFileSync(join(personalHome(), '.import-offered'), `declined ${new Date().toISOString()}\n`);
      return say(['Noted: the import will not be offered again.']);
    default:
      return refuse(['usage: library.mjs orgs | specialists | lenses | show job|lens <id> | org <name> [--json] | save-job|save-lens <file> [--replace] | save-org <file> [--repo] [--replace] | import <folder or file>... | decline-import']);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    process.stdout.write(`library.mjs: ${err.message}\n`);
    process.exitCode = 2;
  }
}
