#!/usr/bin/env node
/**
 * Local HTTP server for /dev artifact viewer (zero dependencies, standard HTTP only).
 * Usage:
 *   node viewer-server.mjs <artifact-dir> [--port <port>]
 *
 * - Serves skills/dev/assets/viewer.html at GET /
 * - Serves files under <artifact-dir> at GET /files/<relpath>
 * - Handles auto-save & crit-style submit/comment callbacks via standard HTTP POST
 *   (no WebSockets/SSE, compatible with Antigravity Mobile localhost preview).
 * - If a server for the same <artifact-dir> is already running, prints its URL and exits 0.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VIEWER_HTML = path.join(__dirname, 'viewer.html');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.patch': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

function parseArgs(argv) {
  let dir = null;
  let port = 0;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' || a === '-p') {
      port = Number(argv[++i] || 0);
    } else if (!a.startsWith('-') && !dir) {
      dir = a;
    }
  }
  if (!dir) {
    process.stderr.write('Usage: node viewer-server.mjs <artifact-dir> [--port <port>]\n');
    process.exit(2);
  }
  return { dir: path.resolve(dir), port };
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function checkExistingServer(metaPath, targetDir) {
  return new Promise((resolve) => {
    const meta = readJsonSafe(metaPath);
    if (!meta || !meta.port || meta.dir !== targetDir) {
      resolve(null);
      return;
    }
    const req = http.get(
      { host: '127.0.0.1', port: meta.port, path: '/api/health', timeout: 800 },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          try {
            const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (res.statusCode === 200 && j.ok && j.dir === targetDir) {
              resolve(meta);
              return;
            }
          } catch {}
          resolve(null);
        });
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

function safeResolve(baseDir, relPath) {
  const decoded = decodeURIComponent(relPath).replace(/^\/+/, '');
  const full = path.resolve(baseDir, decoded);
  if (full !== baseDir && !full.startsWith(baseDir + path.sep)) {
    return null;
  }
  return full;
}

const { dir: ARTIFACT_DIR, port: REQUESTED_PORT } = parseArgs(process.argv.slice(2));
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const META_PATH = path.join(ARTIFACT_DIR, '.viewer-server.json');
const QUESTIONS_PATH = path.join(ARTIFACT_DIR, 'questions.json');
const COMMENTS_PATH = path.join(ARTIFACT_DIR, 'viewer-comments.json');
const SUBMIT_PATH = path.join(ARTIFACT_DIR, '.viewer-submit.json');

const existing = await checkExistingServer(META_PATH, ARTIFACT_DIR);
if (existing) {
  process.stdout.write(`${JSON.stringify({ reused: true, ...existing })}\n`);
  process.exit(0);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, dir: ARTIFACT_DIR, pid: process.pid });
      return;
    }

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/viewer.html')) {
      const html = fs.readFileSync(VIEWER_HTML, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
      const rel = url.pathname.slice('/files/'.length);
      const target = safeResolve(ARTIFACT_DIR, rel);
      if (!target || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(target).pipe(res);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/interactive') {
      const questions = readJsonSafe(QUESTIONS_PATH, null);
      const commentsDoc = readJsonSafe(COMMENTS_PATH, { comments: [] });
      const submitDoc = readJsonSafe(SUBMIT_PATH, { seq: 0 });
      sendJson(res, 200, {
        questions,
        comments: Array.isArray(commentsDoc?.comments) ? commentsDoc.comments : [],
        submitSeq: submitDoc?.seq || 0,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/questions/save') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const current = readJsonSafe(QUESTIONS_PATH, null);
      if (!current) {
        sendJson(res, 404, { ok: false, error: 'questions.json not found' });
        return;
      }
      const now = new Date().toISOString();
      if (body.answers !== undefined) current.answers = body.answers;
      if (body.rawSelections && typeof body.rawSelections === 'object') current.rawSelections = body.rawSelections;
      if (body.notes && typeof body.notes === 'object') current.notes = body.notes;
      current.updatedAt = now;
      writeJsonAtomic(QUESTIONS_PATH, current);

      const totalCount = Array.isArray(current.questions) ? current.questions.length : 0;
      const answeredCount = (current.questions || []).filter((q) => {
        const val = current.answers?.[q.question];
        return typeof val === 'string' && val.trim().length > 0;
      }).length;
      sendJson(res, 200, { ok: true, savedAt: now, answeredCount, totalCount });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/comments/save') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const now = new Date().toISOString();
      const comments = Array.isArray(body.comments) ? body.comments : [];
      writeJsonAtomic(COMMENTS_PATH, { comments, updatedAt: now });
      sendJson(res, 200, { ok: true, savedAt: now, count: comments.length });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/submit') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const now = new Date().toISOString();
      const action = body.action === 'comment' ? 'comment' : 'submit';
      const page = typeof body.page === 'string' ? body.page : null;

      let currentQ = readJsonSafe(QUESTIONS_PATH, null);
      if (currentQ && (body.answers !== undefined || body.rawSelections || body.notes)) {
        if (body.answers !== undefined) currentQ.answers = body.answers;
        if (body.rawSelections && typeof body.rawSelections === 'object') currentQ.rawSelections = body.rawSelections;
        if (body.notes && typeof body.notes === 'object') currentQ.notes = body.notes;
        currentQ.updatedAt = now;
        if (action === 'submit') currentQ.submittedAt = now;
        writeJsonAtomic(QUESTIONS_PATH, currentQ);
      }

      let comments = readJsonSafe(COMMENTS_PATH, { comments: [] })?.comments || [];
      if (Array.isArray(body.comments)) {
        comments = body.comments;
        writeJsonAtomic(COMMENTS_PATH, { comments, updatedAt: now });
      }

      const openComments = comments.filter((c) => c.status !== 'resolved');
      const prevSubmit = readJsonSafe(SUBMIT_PATH, { seq: 0 });
      const seq = (prevSubmit?.seq || 0) + 1;
      const submitPayload = {
        seq,
        action,
        page,
        submittedAt: now,
        step: currentQ?.step ?? page,
        round: currentQ?.round ?? null,
        answers: currentQ?.answers ?? body.answers ?? {},
        openComments,
      };
      writeJsonAtomic(SUBMIT_PATH, submitPayload);

      const totalCount = Array.isArray(currentQ?.questions) ? currentQ.questions.length : 0;
      const answeredCount = (currentQ?.questions || []).filter((q) => {
        const val = currentQ?.answers?.[q.question];
        return typeof val === 'string' && val.trim().length > 0;
      }).length;

      sendJson(res, 200, {
        ok: true,
        action,
        seq,
        savedAt: now,
        submittedAt: now,
        answeredCount,
        totalCount,
        openCommentsCount: openComments.length,
      });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    process.stderr.write(`viewer-server error [${req.method} ${url.pathname}]: ${err}\n`);
    sendJson(res, 500, { ok: false, error: String(err) });
  }
});

function cleanup() {
  const cur = readJsonSafe(META_PATH);
  if (cur && cur.pid === process.pid) {
    try { fs.unlinkSync(META_PATH); } catch {}
  }
}

process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && REQUESTED_PORT !== 0) {
    server.listen(0, '127.0.0.1');
    return;
  }
  process.stderr.write(`${err}\n`);
  process.exit(1);
});

server.listen(REQUESTED_PORT, '127.0.0.1', () => {
  const addr = server.address();
  const meta = {
    pid: process.pid,
    port: addr.port,
    url: `http://localhost:${addr.port}`,
    dir: ARTIFACT_DIR,
    startedAt: new Date().toISOString(),
  };
  writeJsonAtomic(META_PATH, meta);
  process.stdout.write(`${JSON.stringify({ reused: false, ...meta })}\n`);
});
