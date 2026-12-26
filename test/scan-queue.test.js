import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createScanQueue, inspectFile, parsePolicy, scanOnDemand, UploadError } from '../lib/upload-policy.js';

describe('On-demand scanning', () => {
  it('serializes scans, bounds the backlog and releases the slot after rejection', async () => {
    const queue = createScanQueue();
    const order = [];
    let release;
    const first = queue.run(() => new Promise((_, reject) => {
      release = () => reject(new UploadError(422, 'Rejected'));
    }));
    const rest = [1, 2, 3, 4].map(i => queue.run(async () => {
      order.push(i);
      await Promise.resolve();
      order.push(-i);
    }));
    await assert.rejects(queue.run(() => assert.fail()), { status: 503 });
    assert.deepEqual(order, []);
    release();
    await assert.rejects(first, { status: 422 });
    await Promise.all(rest);
    assert.deepEqual(order, [1,-1,2,-2,3,-3,4,-4]);
    assert.deepEqual(queue.status(), { busy: false, waiting: 0, clean: 4, rejected: 1, errors: 0 });
  });

  it('requires a completed one-file scan, and distinguishes rejection from scanner failure', async () => {
    const result = stdout => scanOnDemand('notes.txt', async () => ({ stdout }));
    await result('Scanned files: 1\nInfected files: 0\n');
    await assert.rejects(result('Scanned files: 0\nInfected files: 0\n'), { status: 503 });
    for (const [code, status] of [[1, 422], [2, 503], ['ENOENT', 503]]) {
      await assert.rejects(scanOnDemand('notes.txt', async () => {
        throw Object.assign(new Error('mock scanner'), { code });
      }), { status });
    }
  });

  it('keeps legacy policies enabled and can skip only the virus scan', async () => {
    const base = { guestMB: '1', memberMB: '2', maxFiles: '3', ext_txt: 'on' };
    assert.equal(parsePolicy(base).scanEnabled, true);
    assert.equal(parsePolicy({ ...base, disableScan: 'on' }).scanEnabled, false);
    assert.equal(parsePolicy({ ...base, scanEnabled: false }).scanEnabled, false);

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'upload-policy-'));
    const file = path.join(dir, 'note.txt');
    try {
      await fs.writeFile(file, 'safe text');
      await inspectFile(file, 'note.txt', 1024, false);
      await assert.rejects(inspectFile(file, 'note.txt', 2, false), { status: 413 });
      await assert.rejects(inspectFile(file, 'note.png', 1024, false), { status: 415 });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
