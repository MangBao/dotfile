#!/usr/bin/env node
// Look at a video on this machine with ffmpeg: nothing is uploaded. Node 18+.
//   node frames.mjs info  <file>                                    length, size, sound
//   node frames.mjs sheet <file> [--start 0:30] [--end 1:10] [--count 12]   one overview picture
//   node frames.mjs shot  <file> --at 0:35,0:41.5 [--width 1600]    sharp pictures at these moments
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const HELP = `usage:
  node frames.mjs info  <file>
  node frames.mjs sheet <file> [--start 0:30] [--end 1:10] [--count 12]
  node frames.mjs shot  <file> --at 0:35,0:41.5 [--width 1600]
Times: 35, 0:35.5 or 1:02:03. Pictures go to the temp folder; delete them when done.`;
function fail(msg) { console.error(`frames: ${msg}`); process.exit(1); }

// Where winget puts ffmpeg: a terminal or editor opened before the install does not have it on PATH yet.
// Links holds aliases when Windows allows symlinks; otherwise only the package folder is there.
function wingetFiles(name) {
  if (!process.env.LOCALAPPDATA) return [];
  const root = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet'), packages = path.join(root, 'Packages');
  const dirs = p => { try { return fs.readdirSync(p, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(p, e.name)); } catch { return []; } };
  const bins = dirs(packages).filter(d => /ffmpeg/i.test(path.basename(d))).flatMap(d => dirs(d)).map(d => path.join(d, 'bin'));
  return [path.join(root, 'Links'), ...bins.sort().reverse()].map(d => path.join(d, `${name}.exe`)).filter(f => fs.existsSync(f));
}
function tool(name) {
  for (const exe of [name, ...wingetFiles(name)]) {
    if (spawnSync(exe, ['-version'], { stdio: 'ignore' }).status === 0) return exe;
  }
  return fail(`${name} not found. Tell the user and stop: do not upload the video instead unless they say so. Install: ${process.platform === 'win32' ? 'winget install Gyan.FFmpeg' : process.platform === 'darwin' ? 'brew install ffmpeg' : 'sudo apt install ffmpeg'}`);
}
function seconds(v, flag) {
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(v)) fail(`${flag}: "${v}" is not a time like 35, 0:35.5 or 1:02:03`);
  return v.split(':').reduce((t, x) => t * 60 + Number(x), 0);
}
const clock = s => {
  const t = Math.round(s * 10) / 10, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${(t % 60).toFixed(1).padStart(4, '0')}`;
};

let opt, args;
try {
  ({ values: opt, positionals: args } = parseArgs({ allowPositionals: true, options: {
    start: { type: 'string' }, end: { type: 'string' }, count: { type: 'string', default: '12' }, at: { type: 'string' },
    width: { type: 'string', default: '1600' }, help: { type: 'boolean', short: 'h' },
  } }));
} catch (e) { fail(`${e.message}\n${HELP}`); }
if (opt.help || !args.length) { console.log(HELP); process.exit(0); }
const [cmd, file] = args;
if (!['info', 'sheet', 'shot'].includes(cmd) || args.length !== 2) fail(HELP);
if (!fs.existsSync(file) || !fs.statSync(file).isFile()) fail(`no such file: ${file}`);

const probe = spawnSync(tool('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', path.resolve(file)], { encoding: 'utf8' });
if (probe.status !== 0) fail(`cannot read this video: ${probe.stderr.trim()}`);
const meta = JSON.parse(probe.stdout), v = meta.streams?.find(s => s.codec_type === 'video'), duration = Number(meta.format?.duration);
if (!v || !(duration > 0)) fail('no video picture in this file');
const sound = meta.streams.some(s => s.codec_type === 'audio');
if (cmd === 'info') {
  console.log(`length ${clock(duration)} (${duration.toFixed(1)}s), ${v.width}x${v.height}, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB, ${sound ? 'has a sound track' : 'no sound'}`);
  process.exit(0);
}

const ffmpeg = tool('ffmpeg');
const out = path.join(os.tmpdir(), 'video-frames');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(out, `${path.basename(file, path.extname(file)).replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}-`));
function grab(t, dst, width) {
  // The very last frames are often not decodable: step back a little
  for (const back of [0, 0.2, 0.7]) {
    spawnSync(ffmpeg, ['-v', 'error', '-y', '-ss', String(Math.max(0, t - back)), '-i', path.resolve(file), '-frames:v', '1',
      '-vf', `scale='min(${width},iw)':-2`, dst], { stdio: 'ignore' });
    if (fs.existsSync(dst) && fs.statSync(dst).size) return true;
  }
  return false;
}

if (cmd === 'shot') {
  if (!opt.at) fail('shot needs --at 0:35,0:41');
  const width = Number(opt.width);
  if (!(width >= 100 && width <= 4000)) fail('--width must be 100 to 4000');
  for (const raw of opt.at.split(',').map(s => s.trim()).filter(Boolean)) {
    const t = seconds(raw, '--at');
    if (t > duration) { console.error(`skipped ${raw}: the video ends at ${clock(duration)}`); continue; }
    const dst = path.join(dir, `${clock(t).replace(/[:.]/g, '-')}.png`);
    if (grab(t, dst, width)) console.log(`${clock(t)}  ${dst}`); else console.error(`no picture at ${raw}`);
  }
} else {
  const start = opt.start ? seconds(opt.start, '--start') : 0, end = Math.min(opt.end ? seconds(opt.end, '--end') : duration, duration);
  const count = Number(opt.count);
  if (!(end > start)) fail('--end must be after --start, and inside the video');
  if (!Number.isInteger(count) || count < 2 || count > 30) fail('--count must be 2 to 30');
  const step = (end - start) / count, cols = v.width >= v.height ? Math.min(count, 3) : Math.min(count, 6), rows = Math.ceil(count / cols), times = [];
  for (let i = 0; i < count; i++) {
    const t = start + step * (i + 0.5);
    if (grab(t, path.join(dir, `cell-${String(times.length).padStart(2, '0')}.png`), v.width >= v.height ? 640 : 320)) times.push(t);
  }
  if (!times.length) fail('no picture could be read');
  const sheet = path.join(dir, 'sheet.jpg');
  const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-i', path.join(dir, 'cell-%02d.png'), '-frames:v', '1', '-vf', `tile=${cols}x${rows}:padding=6:color=red`, '-q:v', '3', sheet], { encoding: 'utf8' });
  if (r.status !== 0) fail(r.stderr.trim());
  for (const f of fs.readdirSync(dir)) if (f.startsWith('cell-')) fs.rmSync(path.join(dir, f));
  console.log(sheet);
  for (let y = 0; y < Math.ceil(times.length / cols); y++) console.log(`row ${y + 1}: ${times.slice(y * cols, (y + 1) * cols).map(clock).join('  ')}`);
}
