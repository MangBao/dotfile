#!/usr/bin/env node
// Ask Gemini about a video and print the answer. Node 18+, no packages.
//   node gemini-video.mjs <file | YouTube URL> [--prompt "..."] [--start 0:30] [--end 1:10]
//                         [--fps 2] [--low] [--model <id>] [--out <file>] [--keep]
// Key: GEMINI_API_KEY in the environment or in .env of the dotfiles repo
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HELP = `usage: node gemini-video.mjs <file | YouTube URL> [options]
  --prompt <text>  what to look for (default: timeline, on-screen text, speech)
  --start <time>   first moment to look at: 35, 0:35 or 1:02:03
  --end <time>     last moment
  --fps <n>        frames per second to sample (default 1; raise it for fast UI changes)
  --low            low media resolution: cheaper, worse at small text
  --model <id>     default gemini-3.8-flash, or $GEMINI_VIDEO_MODEL
  --out <file>     also write the answer to a file
  --keep           do not delete the uploaded file from Google (it expires there by itself)`;
const DEFAULT_PROMPT = `Describe this video for a software engineer who cannot watch it.
1. Timeline: what happens, with MM:SS for every step.
2. On-screen text that matters, copied exactly: errors, URLs, field values, code.
3. Speech, transcribed with MM:SS, if there is any.
Say so when something is unreadable or unclear. Do not guess.`;
const MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.avi': 'video/x-msvideo',
  '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg', '.wmv': 'video/x-ms-wmv', '.flv': 'video/x-flv', '.3gp': 'video/3gpp',
};
// Tests can point this at a local fake server; the key is never sent to any other host
const base = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.GEMINI_VIDEO_TEST_BASE ?? '')
  ? process.env.GEMINI_VIDEO_TEST_BASE : 'https://generativelanguage.googleapis.com';

function fail(msg) { console.error(`gemini-video: ${msg}`); process.exit(1); }
const log = msg => console.error(msg); // stdout is only the answer

function apiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  // The installer fills in the repo path; run straight from the repo, it is three folders up
  const repo = '{{REPO_FWD}}';
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = repo.startsWith('{{') ? path.join(here, '..', '..', '..', '.env') : path.join(repo, '.env');
  try {
    const m = /^\s*GEMINI_API_KEY\s*=\s*(.+?)\s*$/m.exec(fs.readFileSync(file, 'utf8'));
    if (m) return m[1].replace(/^(["'])(.*)\1$/, '$2');
  } catch { /* reported below */ }
  return fail(`GEMINI_API_KEY is not set. Put it in ${file} or in the environment.`);
}
function seconds(v, flag) {
  if (v === undefined) return undefined;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(v)) fail(`${flag}: "${v}" is not a time like 35, 0:35 or 1:02:03`);
  return v.split(':').reduce((t, x) => t * 60 + Number(x), 0);
}
// node:http(s) instead of fetch: streams big files with a Content-Length and has no 5 minute limit
function request(method, url, { headers = {}, json, file } = {}) {
  return new Promise((resolve, reject) => {
    const body = json === undefined ? null : Buffer.from(JSON.stringify(json));
    const u = new URL(url);
    const req = (u.protocol === 'http:' ? http : https).request(u, { method, headers: {
      ...(body && { 'Content-Type': 'application/json', 'Content-Length': body.length }), ...headers,
    } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let data = {};
        try { data = JSON.parse(text); } catch { /* not JSON */ }
        if (res.statusCode >= 200 && res.statusCode < 300) resolve({ data, headers: res.headers });
        else reject(new Error(`HTTP ${res.statusCode}: ${data.error?.message ?? text.slice(0, 300)}`));
      });
    });
    req.on('error', reject);
    if (file) fs.createReadStream(file).on('error', e => req.destroy(e)).pipe(req);
    else req.end(body);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

let values, positionals;
try {
  ({ values, positionals } = parseArgs({ allowPositionals: true, options: {
    prompt: { type: 'string', default: DEFAULT_PROMPT }, start: { type: 'string' }, end: { type: 'string' },
    fps: { type: 'string' }, low: { type: 'boolean' }, model: { type: 'string' }, out: { type: 'string' },
    keep: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } }));
} catch (e) { fail(`${e.message}\n${HELP}`); }
if (values.help) { console.log(HELP); process.exit(0); }
if (positionals.length !== 1) fail(`give exactly one video\n${HELP}`);
const video = positionals[0];
const start = seconds(values.start, '--start'), end = seconds(values.end, '--end');
if (start !== undefined && end !== undefined && end <= start) fail('--end must be after --start');
const fps = values.fps === undefined ? undefined : Number(values.fps);
if (fps !== undefined && !(fps > 0 && fps <= 24)) fail('--fps must be between 0 and 24');
const model = values.model ?? process.env.GEMINI_VIDEO_MODEL ?? 'gemini-3.8-flash';
if (!/^[\w.-]+$/.test(model)) fail(`bad model id "${model}"`);

const youtube = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(video);
let mime, size;
if (!youtube) {
  if (/^https?:/.test(video)) fail('only local files and public YouTube URLs work: download the video first');
  if (!fs.existsSync(video) || !fs.statSync(video).isFile()) fail(`no such file: ${video}`);
  mime = MIME[path.extname(video).toLowerCase()];
  if (!mime) fail(`unsupported type "${path.extname(video)}". Supported: ${Object.keys(MIME).join(' ')}`);
  size = fs.statSync(video).size;
  if (!size) fail('the file is empty');
}
const auth = { 'x-goog-api-key': apiKey() };

let uploaded, error;
try {
  let fileData = { fileUri: video };
  if (!youtube) {
    log(`Uploading ${path.basename(video)} (${(size / 1e6).toFixed(1)} MB) to Google...`);
    const begin = await request('POST', `${base}/upload/v1beta/files`, {
      headers: { ...auth, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': size, 'X-Goog-Upload-Header-Content-Type': mime },
      json: { file: { display_name: 'video' } },
    });
    const url = begin.headers['x-goog-upload-url'];
    if (!url) throw new Error('Google returned no upload URL');
    const up = await request('POST', url, {
      headers: { 'Content-Length': size, 'X-Goog-Upload-Offset': 0, 'X-Goog-Upload-Command': 'upload, finalize' }, file: video,
    });
    uploaded = up.data.file;
    if (!uploaded?.name) throw new Error('unexpected upload response');
    log('Processing...');
    for (let waited = 0; uploaded.state !== 'ACTIVE'; waited += 3) {
      if (uploaded.state === 'FAILED') throw new Error('Google could not process this video');
      if (waited > 900) throw new Error('still processing after 15 minutes');
      await sleep(base.startsWith('http:') ? 10 : 3000);
      uploaded = (await request('GET', `${base}/v1beta/${uploaded.name}`, { headers: auth })).data;
    }
    fileData = { fileUri: uploaded.uri, mimeType: uploaded.mimeType ?? mime };
  }
  const videoMetadata = {
    ...(start !== undefined && { startOffset: `${start}s` }), ...(end !== undefined && { endOffset: `${end}s` }), ...(fps && { fps }),
  };
  log(`Asking ${model}...`);
  const { data } = await request('POST', `${base}/v1beta/models/${model}:generateContent`, { headers: auth, json: {
    contents: [{ role: 'user', parts: [
      { fileData, ...(Object.keys(videoMetadata).length && { videoMetadata }) }, { text: values.prompt },
    ] }],
    ...(values.low && { generationConfig: { mediaResolution: 'MEDIA_RESOLUTION_LOW' } }),
  } });
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('').trim();
  if (!text) throw new Error(`no answer (${data.promptFeedback?.blockReason ?? cand?.finishReason ?? 'empty response'})`);
  console.log(text);
  if (values.out) fs.writeFileSync(values.out, text + '\n');
  if (cand.finishReason && cand.finishReason !== 'STOP') log(`Warning: the answer may be cut off (${cand.finishReason})`);
  const u = data.usageMetadata;
  if (u) log(`Tokens: ${u.promptTokenCount ?? 0} in, ${(u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)} out`);
} catch (e) { error = e; }
if (uploaded?.name && !values.keep) {
  try { await request('DELETE', `${base}/v1beta/${uploaded.name}`, { headers: auth }); }
  catch (e) { log(`Warning: could not delete the uploaded copy (${e.message}); Google deletes it after about 48 hours`); }
}
if (error) fail(error.message);
