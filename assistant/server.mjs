// Reze: personal 3D assistant server.
// - Serves the assistant page and the Three.js vendor files.
// - POST /api/chat          -> Groq or Google Gemini (set REZE_PROVIDER and the matching key)
// - POST /api/photo-to-3d   -> photo to GLB via the local depth pipeline (no paid API)
// - GET  /api/models/:file  -> serves generated GLB files saved in assistant/output
//
// No dependencies beyond Node 22 built-ins and the already-installed three package.

import http from 'node:http';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

const PORT = Number(process.env.REZE_PORT || 5900);
const PROVIDER = (process.env.REZE_PROVIDER || 'groq').toLowerCase(); // 'groq' or 'gemini'
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.REZE_GROQ_MODEL || 'llama-3.3-70b-versatile';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.REZE_GEMINI_MODEL || 'gemini-2.0-flash';
const chatKey = () => (PROVIDER === 'gemini' ? GEMINI_KEY : GROQ_KEY);
const PYTHON = process.env.REZE_PYTHON || 'python3';
const DEPTH_MODEL = process.env.REZE_DEPTH_MODEL || 'depth-anything/Depth-Anything-V2-Small-hf';
const OUT_DIR = process.env.REZE_OUTPUT || path.join(here, 'output');
const MAX_BODY = 15 * 1024 * 1024; // 15 MB, enough for a phone photo

const SYSTEM_PROMPT = `You are Reze, a personal assistant living inside a 3D avatar in the browser.
Be concise, practical and friendly. Ask one clarifying question when a request is ambiguous.
You do not have access to the user's accounts, files or calendar unless they paste the content.`;

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function send(res, status, body, type = 'application/json') {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

async function serveFile(res, filePath) {
  try {
    const data = await readFile(filePath);
    send(res, 200, data, mime[path.extname(filePath)] || 'application/octet-stream');
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

// ---- Chat -----------------------------------------------------------------

async function callGroq(messages) {
  const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: GROQ_MODEL,
      max_tokens: 1024,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
    }),
  });
  const data = await upstream.json();
  if (!upstream.ok) throw new Error(data?.error?.message || 'Groq error');
  return data.choices?.[0]?.message?.content || '';
}

async function callGemini(messages) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const upstream = await fetch(url, {
    method: 'POST',
    headers: { 'x-goog-api-key': GEMINI_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      generationConfig: { maxOutputTokens: 1024 },
    }),
  });
  const data = await upstream.json();
  if (!upstream.ok) throw new Error(data?.error?.message || 'Gemini error');
  return (data.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
}

async function handleChat(req, res) {
  if (!chatKey()) {
    const name = PROVIDER === 'gemini' ? 'GEMINI_API_KEY' : 'GROQ_API_KEY';
    return send(res, 503, { error: `Set ${name} in assistant/.env to enable chat.` });
  }
  const body = await readJson(req);
  const history = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  const messages = history
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
  if (messages.length === 0 || messages.at(-1).role !== 'user') {
    return send(res, 400, { error: 'Send a user message.' });
  }
  try {
    const reply = PROVIDER === 'gemini' ? await callGemini(messages) : await callGroq(messages);
    send(res, 200, { reply });
  } catch (err) {
    send(res, 502, { error: err.message });
  }
}

// ---- Photo to 3D (own pipeline, see assistant/photo3d/make_model.py) -------

function runPhotoTo3d(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    execFile(PYTHON, [path.join(here, 'photo3d/make_model.py'), inputPath, outputPath, '--depth-model', DEPTH_MODEL],
      { timeout: 10 * 60 * 1000 },
      (err, stdout, stderr) => (err ? reject(new Error(stderr.trim() || err.message)) : resolve(stdout.trim())));
  });
}

// ---- Model library ------------------------------------------------------------
// Every generated model is kept in OUT_DIR until you delete it. library.json
// records the list and which model is the active avatar.

const LIBRARY = path.join(OUT_DIR, 'library.json');

async function loadLibrary() {
  try {
    return JSON.parse(await readFile(LIBRARY, 'utf8'));
  } catch {
    return { active: null, models: [] };
  }
}

async function saveLibrary(lib) {
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(LIBRARY, JSON.stringify(lib, null, 2));
}

async function handleLibraryList(res) {
  send(res, 200, await loadLibrary());
}

async function handleLibrarySelect(req, res) {
  const { id } = await readJson(req);
  const lib = await loadLibrary();
  if (!lib.models.some((m) => m.id === id)) return send(res, 404, { error: 'No such model' });
  lib.active = id;
  await saveLibrary(lib);
  send(res, 200, lib);
}

async function handleLibraryDelete(res, id) {
  const lib = await loadLibrary();
  const entry = lib.models.find((m) => m.id === id);
  if (!entry) return send(res, 404, { error: 'No such model' });
  lib.models = lib.models.filter((m) => m.id !== id);
  if (lib.active === id) lib.active = lib.models.at(-1)?.id ?? null;
  await unlink(path.join(OUT_DIR, entry.file)).catch(() => {});
  await saveLibrary(lib);
  send(res, 200, lib);
}

async function handlePhotoTo3d(req, res) {
  const body = await readJson(req);
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(body.image || '');
  if (!match) return send(res, 400, { error: 'Send image as a PNG, JPEG or WebP data URL.' });
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 10 * 1024 * 1024) return send(res, 413, { error: 'Image over 10 MB.' });

  await mkdir(OUT_DIR, { recursive: true });
  const id = randomUUID();
  const ext = match[1].split('/')[1].replace('jpeg', 'jpg');
  const inputPath = path.join(OUT_DIR, `${id}.${ext}`);
  const file = `${id}.glb`;
  await writeFile(inputPath, buffer);
  try {
    await runPhotoTo3d(inputPath, path.join(OUT_DIR, file));
  } finally {
    await unlink(inputPath).catch(() => {});
  }

  const lib = await loadLibrary();
  const name = (typeof body.name === 'string' && body.name.trim()) || `Model ${lib.models.length + 1}`;
  lib.models.push({ id, name: name.slice(0, 60), file, createdAt: new Date().toISOString() });
  lib.active = id; // a new model becomes the avatar; switch back any time
  await saveLibrary(lib);
  send(res, 200, lib);
}

// ---- Routing ----------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;

    if (req.method === 'POST' && p === '/api/chat') return await handleChat(req, res);
    if (req.method === 'POST' && p === '/api/photo-to-3d') return await handlePhotoTo3d(req, res);
    if (req.method === 'GET' && p === '/api/library') return await handleLibraryList(res);
    if (req.method === 'POST' && p === '/api/library/select') return await handleLibrarySelect(req, res);
    if (req.method === 'DELETE' && p.startsWith('/api/library/')) return await handleLibraryDelete(res, decodeURIComponent(p.slice('/api/library/'.length)));

    if (req.method === 'GET' && p.startsWith('/api/models/')) {
      const name = path.basename(p);
      if (!/^[0-9a-f-]+\.glb$/.test(name)) return send(res, 400, { error: 'Bad name' });
      return serveFile(res, path.join(OUT_DIR, name));
    }

    if (req.method === 'GET' && p.startsWith('/vendor/three/')) {
      const rel = p.slice('/vendor/three/'.length);
      return serveFile(res, path.join(root, 'node_modules/three/build', path.normalize(rel)));
    }

    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return serveFile(res, path.join(here, 'index.html'));
    }
    if (req.method === 'GET' && (p === '/story' || p === '/story/')) {
      return serveFile(res, path.join(here, 'story/reze.html'));
    }
    if (req.method === 'GET' && p.startsWith('/story/assets/')) {
      return serveFile(res, path.join(here, 'assets', path.normalize(p.slice('/story/assets/'.length)).replace(/^(\.\.[/\\])+/, '')));
    }
    if (req.method === 'GET' && p.startsWith('/story/')) {
      const rel = path.normalize(p.slice('/story/'.length)).replace(/^(\.\.[/\\])+/, '');
      return serveFile(res, path.join(here, 'story', rel));
    }
    if (req.method === 'GET' && p === '/app.js') {
      return serveFile(res, path.join(here, 'app.js'));
    }
    send(res, 404, { error: 'Not found' });
  } catch (err) {
    send(res, err.status || 500, { error: err.message || 'Server error' });
  }
});

server.listen(PORT, () => {
  console.log(`Reze running at http://localhost:${PORT}`);
  console.log(`Chat (${PROVIDER}): ${chatKey() ? 'on' : 'off (set the API key in assistant/.env)'} · Photo to 3D: local (needs ${PYTHON} with torch and transformers)`);
});
