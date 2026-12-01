// Simulates Pip drawing Space icons at creation: one model call per Space,
// system prompt = pip-draw-prompt.md (ICONS.md), user turn = name + first message.
// Usage: node run-draws.mjs <outDir> <model> [ids...] [--tag=suffix]
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { sanitizeIcon, extractSvg } from './sanitize.js';

const args = process.argv.slice(2);
const tag = (args.find((a) => a.startsWith('--tag=')) ?? '--tag=').slice(6);
const [outDir, model, ...ids] = args.filter((a) => !a.startsWith('--'));
const spaces = JSON.parse(readFileSync(new URL('./spaces.json', import.meta.url)))
  .filter((s) => !ids.length || ids.includes(s.id));
mkdirSync(outDir, { recursive: true });

const call = (systemFile, user) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  const p = spawn('claude', ['-p', '--model', model, '--system-prompt-file', systemFile, '--tools', '',
    '--no-session-persistence', '--output-format', 'json', '--setting-sources', '', user],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.on('close', () => { try { resolve({ ...JSON.parse(out), wall_ms: Date.now() - t0 }); } catch (e) { reject(new Error(out.slice(0, 400))); } });
});

// Baseline: the CLI adds its own context. Measure it with a one-line system prompt and subtract.
const baseFile = `${outDir}/_base.md`;
writeFileSync(baseFile, 'Reply with the word ok.');
const base = await call(baseFile, 'ok');
const inTok = (r) => { const u = r.modelUsage[Object.keys(r.modelUsage).find((k) => !k.includes('haiku')) ?? Object.keys(r.modelUsage)[0]];
  return u.inputTokens + u.cacheReadInputTokens + u.cacheCreationInputTokens; };
const baseIn = inTok(base);

const rows = await Promise.all(spaces.map(async (s) => {
  const r = await call(new URL('./pip-draw-prompt.md', import.meta.url).pathname, `Space name: ${s.name}\nFirst message: ${s.first}`);
  const raw = extractSvg(r.result);
  let svg = null, error = null;
  try { svg = sanitizeIcon(raw); } catch (e) { error = e.message; }
  const name = `${s.id}${tag}`;
  if (raw) writeFileSync(`${outDir}/${name}.raw.svg`, raw);
  if (svg) writeFileSync(`${outDir}/${name}.svg`, svg);
  const u = Object.entries(r.modelUsage).find(([k]) => !k.includes('haiku') || model.includes('haiku'))[1];
  return { id: name, model, api_ms: r.duration_api_ms, ttft_ms: r.ttft_ms, wall_ms: r.wall_ms,
    input_tokens_est: inTok(r) - baseIn, output_tokens: u.outputTokens, bytes: svg?.length ?? null, ok: !!svg, error };
}));
writeFileSync(`${outDir}/metrics${tag}.json`, JSON.stringify({ baseline_cli_input_tokens: baseIn, rows }, null, 1));
console.table(rows);
