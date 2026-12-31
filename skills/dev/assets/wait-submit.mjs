#!/usr/bin/env node
/**
 * Wait for a user submit or comment action from dev viewer (HTTP mode).
 * Usage:
 *   node wait-submit.mjs <artifact-dir>
 *
 * Watches <artifact-dir>/.viewer-submit.json until `seq` increments,
 * prints the payload JSON to stdout, and exits 0 (crit-style reactive wakeup).
 */
import fs from 'node:fs';
import path from 'node:path';

const dirArg = process.argv[2];
if (!dirArg) {
  process.stderr.write('Usage: node wait-submit.mjs <artifact-dir>\n');
  process.exit(2);
}

const ARTIFACT_DIR = path.resolve(dirArg);
const SUBMIT_PATH = path.join(ARTIFACT_DIR, '.viewer-submit.json');
const POLL_MS = 300;

function readSafe() {
  try {
    return JSON.parse(fs.readFileSync(SUBMIT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

const initial = readSafe();
const startSeq = initial?.seq || 0;

process.stderr.write(`Waiting for viewer submit/comment in ${ARTIFACT_DIR} (seq > ${startSeq})...\n`);

const timer = setInterval(() => {
  const cur = readSafe();
  if (!cur) return;
  if ((cur.seq || 0) > startSeq && cur.submittedAt) {
    clearInterval(timer);
    process.stdout.write(JSON.stringify(cur, null, 2) + '\n');
    process.exit(0);
  }
}, POLL_MS);

process.on('SIGINT', () => { clearInterval(timer); process.exit(130); });
process.on('SIGTERM', () => { clearInterval(timer); process.exit(143); });
