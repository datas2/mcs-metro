import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Socket } from 'node:net';
import { app } from '../../server/index';

interface MockResponse {
  status: number;
  headers: Record<string, string | string[] | number | undefined>;
  body: unknown;
}

function invokeApp(
  method: string,
  url: string,
  jsonBody?: Record<string, unknown>
): Promise<MockResponse> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = { 'content-type': 'application/json' };

    const rawBody = jsonBody ? JSON.stringify(jsonBody) : '';
    if (rawBody) {
      req.headers['content-length'] = String(Buffer.byteLength(rawBody));
    }

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return origWrite(chunk as never, ...(rest as [never]));
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const text = Buffer.concat(chunks).toString('utf-8');
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // Keep raw text if not JSON
      }
      resolve({ status: res.statusCode, headers: res.getHeaders(), body: parsed });
      return origEnd(chunk as never, ...(rest as [never]));
    }) as typeof res.end;

    (app as unknown as (r: http.IncomingMessage, s: http.ServerResponse, next: (e?: unknown) => void) => void)(
      req,
      res,
      (err?: unknown) => {
        if (err) reject(err);
      }
    );

    if (rawBody) {
      req.push(rawBody);
    }
    req.push(null);
  });
}

describe('Express Server API Integration', () => {
  it('returns preset cities and security headers from GET /api/cities', async () => {
    const res = await invokeApp('GET', '/api/cities');
    assert.equal(res.status, 200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    const data = res.body as { cities: Array<{ id: string; name: string }> };
    assert.ok(Array.isArray(data.cities) && data.cities.length >= 3);
    assert.ok(data.cities.some((c) => c.id === 'campinas'));
  });

  it('validates invalid and out-of-range coordinates on POST /api/pois/station', async () => {
    const res = await invokeApp('POST', '/api/pois/station', {
      lat: 'bad',
      lng: null,
    });
    assert.equal(res.status, 400);
    const data = res.body as { error: string };
    assert.equal(data.error, 'Invalid coordinates.');

    const outOfRange = await invokeApp('POST', '/api/pois/station', {
      lat: 999,
      lng: -47.06,
    });
    assert.equal(outOfRange.status, 400);
  });

  it('validates missing fields on POST /api/cities/custom', async () => {
    const res = await invokeApp('POST', '/api/cities/custom', { name: 'Test' });
    assert.equal(res.status, 400);
  });

  it('saves, lists, and deletes a network via /api/saves', async () => {
    const testId = `integration-test-${Date.now()}`;
    const saveRes = await invokeApp('POST', '/api/saves', {
      id: testId,
      name: 'Integration Test Map',
      cityId: 'campinas',
      cityName: 'Campinas',
      center: [-22.9, -47.06],
      zoom: 13,
      budgetMillions: 1000,
      stations: [],
      lines: [],
    });
    assert.equal(saveRes.status, 200);

    const listRes = await invokeApp('GET', '/api/saves');
    assert.equal(listRes.status, 200);
    const listData = listRes.body as { saves: Array<{ id: string }> };
    assert.ok(listData.saves.some((s) => s.id === testId));

    const delRes = await invokeApp('DELETE', `/api/saves/${testId}`);
    assert.equal(delRes.status, 200);
  });
});
