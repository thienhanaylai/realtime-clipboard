import assert from 'node:assert/strict';
import { createScanQueue, scanOnDemand, UploadError } from '../lib/upload-policy.js';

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
});
