import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { POI_CACHE_TTL_MS, pruneExpiredPoiCache } from '../../server/poiService';

describe('POI Cache 24h TTL', () => {
  it('prunes poi_*.json files older than 24h while keeping fresh ones', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mcs-poi-cache-'));
    const freshFile = path.join(tmpDir, 'poi_-22.90_-47.06.json');
    const staleFile = path.join(tmpDir, 'poi_-23.55_-46.63.json');

    await fs.writeFile(freshFile, '{}', 'utf-8');
    await fs.writeFile(staleFile, '{}', 'utf-8');

    const pastTime = new Date(Date.now() - POI_CACHE_TTL_MS - 60_000);
    await fs.utimes(staleFile, pastTime, pastTime);

    const removed = await pruneExpiredPoiCache(tmpDir, POI_CACHE_TTL_MS);
    assert.equal(removed, 1);

    const remaining = await fs.readdir(tmpDir);
    assert.deepEqual(remaining, ['poi_-22.90_-47.06.json']);

    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});
