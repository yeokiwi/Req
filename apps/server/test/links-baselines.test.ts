import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, createProject, createUser, makeApp, truncateAll } from './helpers.js';

let app: FastifyInstance;
let token: string;
let base: string;

beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await truncateAll(app);
  const user = await createUser(app);
  token = user.token;
  const project = await createProject(app, user.id, { prefix: 'REQ' });
  base = `/api/v1/projects/${project.id}`;
});

async function createReq(title: string): Promise<{ id: string; key: string }> {
  const res = await app.inject({
    method: 'POST',
    url: `${base}/requirements`,
    headers: auth(token),
    payload: { title },
  });
  return res.json().requirement;
}

describe('links and traceability matrix', () => {
  it('creates typed links and rejects duplicates and self-links', async () => {
    const a = await createReq('a');
    const b = await createReq('b');

    const link = await app.inject({
      method: 'POST',
      url: `${base}/links`,
      headers: auth(token),
      payload: { sourceId: a.id, targetId: b.id, type: 'VERIFIES' },
    });
    expect(link.statusCode).toBe(201);

    const dup = await app.inject({
      method: 'POST',
      url: `${base}/links`,
      headers: auth(token),
      payload: { sourceId: a.id, targetId: b.id, type: 'VERIFIES' },
    });
    expect(dup.statusCode).toBe(409);

    const self = await app.inject({
      method: 'POST',
      url: `${base}/links`,
      headers: auth(token),
      payload: { sourceId: a.id, targetId: a.id, type: 'VERIFIES' },
    });
    expect(self.statusCode).toBe(400);
  });

  it('matrix reports coverage and gaps', async () => {
    const a = await createReq('covered');
    const b = await createReq('target');
    await createReq('uncovered');

    await app.inject({
      method: 'POST',
      url: `${base}/links`,
      headers: auth(token),
      payload: { sourceId: a.id, targetId: b.id, type: 'VERIFIES' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `${base}/traceability-matrix?linkType=VERIFIES`,
      headers: auth(token),
    });
    const matrix = res.json().matrix;
    expect(matrix.rows.length).toBe(3);
    expect(matrix.rows.find((r: { key: string }) => r.key === a.key).covered).toBe(true);
    expect(matrix.rows.filter((r: { covered: boolean }) => r.covered).length).toBe(1);
    expect(matrix.coveragePercent).toBeCloseTo(33.3, 1);
    expect(matrix.cells[a.id][b.id][0].type).toBe('VERIFIES');
  });

  it('requirement links view returns incoming and outgoing', async () => {
    const a = await createReq('a');
    const b = await createReq('b');
    await app.inject({
      method: 'POST',
      url: `${base}/links`,
      headers: auth(token),
      payload: { sourceId: a.id, targetId: b.id, type: 'DEPENDS_ON' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `${base}/requirements/${b.key}/links`,
      headers: auth(token),
    });
    expect(res.json().items.length).toBe(1);
    expect(res.json().items[0].source.key).toBe(a.key);
  });
});

describe('baselines', () => {
  it('pins current versions and compares against current', async () => {
    const a = await createReq('alpha');
    const b = await createReq('beta');

    const created = await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'B1' },
    });
    expect(created.statusCode).toBe(201);
    const baselineId = created.json().baseline.id;
    expect(created.json().baseline.itemCount).toBe(2);

    // change a, delete b, add c
    await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${a.id}`,
      headers: auth(token),
      payload: { title: 'alpha v2' },
    });
    await app.inject({
      method: 'DELETE',
      url: `${base}/requirements/${b.id}`,
      headers: auth(token),
    });
    const c = await createReq('gamma');

    const res = await app.inject({
      method: 'GET',
      url: `${base}/baselines/${baselineId}/compare/current`,
      headers: auth(token),
    });
    const compare = res.json().compare;
    expect(compare.changed.map((e: { key: string }) => e.key)).toEqual([a.key]);
    expect(compare.changed[0].fromVersion).toBe(1);
    expect(compare.changed[0].toVersion).toBe(2);
    expect(compare.removed.map((e: { key: string }) => e.key)).toEqual([b.key]);
    expect(compare.added.map((e: { key: string }) => e.key)).toEqual([c.key]);
    expect(compare.unchangedCount).toBe(0);
  });

  it('baseline detail returns frozen snapshots', async () => {
    const a = await createReq('original title');
    const created = await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'Frozen' },
    });
    const baselineId = created.json().baseline.id;

    await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${a.id}`,
      headers: auth(token),
      payload: { title: 'changed later' },
    });

    const detail = await app.inject({
      method: 'GET',
      url: `${base}/baselines/${baselineId}`,
      headers: auth(token),
    });
    expect(detail.json().items[0].title).toBe('original title');
    expect(detail.json().items[0].version).toBe(1);
  });

  it('compares two baselines', async () => {
    const a = await createReq('a');
    const b1 = await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'B1' },
    });
    await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${a.id}`,
      headers: auth(token),
      payload: { status: 'APPROVED' },
    });
    const b2 = await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'B2' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `${base}/baselines/${b1.json().baseline.id}/compare/${b2.json().baseline.id}`,
      headers: auth(token),
    });
    expect(res.json().compare.changed.length).toBe(1);

    const fieldDiff = await app.inject({
      method: 'GET',
      url: `${base}/baselines/${b1.json().baseline.id}/compare/${b2.json().baseline.id}/requirements/${a.id}`,
      headers: auth(token),
    });
    expect(fieldDiff.json().diff.changes).toContainEqual({
      field: 'status',
      from: 'DRAFT',
      to: 'APPROVED',
    });
  });

  it('rejects duplicate baseline names', async () => {
    await createReq('a');
    await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'Same' },
    });
    const dup = await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'Same' },
    });
    expect(dup.statusCode).toBe(409);
  });
});
