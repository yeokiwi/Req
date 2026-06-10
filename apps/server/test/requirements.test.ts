import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, createProject, createUser, makeApp, truncateAll } from './helpers.js';

let app: FastifyInstance;
let token: string;
let projectId: string;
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
  projectId = project.id;
  base = `/api/v1/projects/${projectId}`;
});

async function createReq(payload: Record<string, unknown>) {
  const res = await app.inject({
    method: 'POST',
    url: `${base}/requirements`,
    headers: auth(token),
    payload,
  });
  return res;
}

describe('requirement CRUD and keys', () => {
  it('generates sequential keys', async () => {
    const r1 = await createReq({ title: 'first' });
    const r2 = await createReq({ title: 'second' });
    expect(r1.json().requirement.key).toBe('REQ-001');
    expect(r2.json().requirement.key).toBe('REQ-002');
  });

  it('generates unique sequential keys under concurrency', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => createReq({ title: `concurrent ${i}` })),
    );
    const keys = results.map((r) => r.json().requirement.key);
    expect(new Set(keys).size).toBe(20);
    const numbers = keys.map((k: string) => parseInt(k.split('-')[1]!, 10)).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('keys are never reused after deletion', async () => {
    const r1 = await createReq({ title: 'will delete' });
    expect(r1.json().requirement.key).toBe('REQ-001');
    await app.inject({
      method: 'DELETE',
      url: `${base}/requirements/REQ-001`,
      headers: auth(token),
    });
    const r2 = await createReq({ title: 'next' });
    expect(r2.json().requirement.key).toBe('REQ-002');
  });

  it('fetches by key or id, case-insensitive', async () => {
    const created = (await createReq({ title: 'fetch me' })).json().requirement;
    for (const idOrKey of [created.id, 'REQ-001', 'req-001']) {
      const res = await app.inject({
        method: 'GET',
        url: `${base}/requirements/${idOrKey}`,
        headers: auth(token),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().requirement.id).toBe(created.id);
    }
  });

  it('filters and paginates the list', async () => {
    await createReq({ title: 'alpha login feature' });
    await createReq({ title: 'beta export feature' });
    await createReq({ title: 'gamma login screen', status: 'APPROVED' });

    const byStatus = await app.inject({
      method: 'GET',
      url: `${base}/requirements?status=APPROVED`,
      headers: auth(token),
    });
    expect(byStatus.json().total).toBe(1);

    const bySearch = await app.inject({
      method: 'GET',
      url: `${base}/requirements?search=login`,
      headers: auth(token),
    });
    expect(bySearch.json().total).toBe(2);

    const paged = await app.inject({
      method: 'GET',
      url: `${base}/requirements?page=2&pageSize=2`,
      headers: auth(token),
    });
    expect(paged.json().items.length).toBe(1);
    expect(paged.json().total).toBe(3);
  });
});

describe('versioning', () => {
  it('creates v1 on create and vN on each edit; diff reports changes', async () => {
    const req = (await createReq({ title: 'v1 title' })).json().requirement;
    expect(req.currentVersion).toBe(1);

    await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${req.id}`,
      headers: auth(token),
      payload: { title: 'v2 title', changeNote: 'retitle' },
    });
    const after = await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${req.id}`,
      headers: auth(token),
      payload: { status: 'APPROVED' },
    });
    expect(after.json().requirement.currentVersion).toBe(3);

    const versions = await app.inject({
      method: 'GET',
      url: `${base}/requirements/${req.id}/versions`,
      headers: auth(token),
    });
    expect(versions.json().items.map((v: { version: number }) => v.version)).toEqual([3, 2, 1]);

    const diff = await app.inject({
      method: 'GET',
      url: `${base}/requirements/${req.id}/diff?from=1&to=3`,
      headers: auth(token),
    });
    const changes = diff.json().diff.changes;
    expect(changes).toContainEqual({ field: 'title', from: 'v1 title', to: 'v2 title' });
    expect(changes).toContainEqual({ field: 'status', from: 'DRAFT', to: 'APPROVED' });
  });

  it('no-op edits do not create versions', async () => {
    const req = (await createReq({ title: 'same' })).json().requirement;
    const res = await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${req.id}`,
      headers: auth(token),
      payload: { title: 'same' },
    });
    expect(res.json().requirement.currentVersion).toBe(1);
  });

  it('enforces status transitions', async () => {
    const req = (await createReq({ title: 't' })).json().requirement;
    const bad = await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${req.id}`,
      headers: auth(token),
      payload: { status: 'VERIFIED' },
    });
    expect(bad.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${req.id}`,
      headers: auth(token),
      payload: { status: 'APPROVED' },
    });
    expect(ok.statusCode).toBe(200);
  });
});

describe('custom attributes', () => {
  beforeEach(async () => {
    await app.inject({
      method: 'POST',
      url: `${base}/attributes`,
      headers: auth(token),
      payload: { name: 'Priority', key: 'priority', type: 'SELECT', options: ['High', 'Low'] },
    });
    await app.inject({
      method: 'POST',
      url: `${base}/attributes`,
      headers: auth(token),
      payload: { name: 'Estimate', key: 'estimate', type: 'NUMBER' },
    });
  });

  it('accepts valid values and coerces numbers', async () => {
    const res = await createReq({
      title: 'with attrs',
      attributes: { priority: 'High', estimate: '5' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().requirement.attributes).toEqual({ priority: 'High', estimate: 5 });
  });

  it('rejects unknown attributes and invalid options', async () => {
    expect((await createReq({ title: 'x', attributes: { bogus: 1 } })).statusCode).toBe(400);
    expect(
      (await createReq({ title: 'x', attributes: { priority: 'Urgent' } })).statusCode,
    ).toBe(400);
  });

  it('enforces required attributes', async () => {
    await app.inject({
      method: 'POST',
      url: `${base}/attributes`,
      headers: auth(token),
      payload: { name: 'Owner', key: 'owner', type: 'TEXT', required: true },
    });
    expect((await createReq({ title: 'missing owner' })).statusCode).toBe(400);
    expect(
      (await createReq({ title: 'has owner', attributes: { owner: 'me' } })).statusCode,
    ).toBe(201);
  });
});
