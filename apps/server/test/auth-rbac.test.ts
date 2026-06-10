import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, auth, createProject, createUser, makeApp, truncateAll } from './helpers.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await truncateAll(app);
});

describe('auth', () => {
  it('registers, logs in, and returns me', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'a@b.co', password: 'password123', displayName: 'A' },
    });
    expect(reg.statusCode).toBe(201);
    // first registered user becomes global admin
    expect(reg.json().user.isAdmin).toBe(true);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'a@b.co', password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
    const token = login.json().accessToken;

    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth(token) });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe('a@b.co');
  });

  it('rejects bad credentials and missing tokens', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'no@one.co', password: 'wrong-pass' },
    });
    expect(login.statusCode).toBe(401);

    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(me.statusCode).toBe(401);
  });

  it('refreshes the access token via cookie', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'a@b.co', password: 'password123', displayName: 'A' },
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'a@b.co', password: 'password123' },
    });
    const cookie = login.cookies.find((c) => c.name === 'req_refresh');
    expect(cookie).toBeDefined();

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { req_refresh: cookie!.value },
    });
    expect(refresh.statusCode).toBe(200);
    expect(refresh.json().accessToken).toBeTruthy();
  });
});

describe('project RBAC', () => {
  it('non-members get 403 on reads, viewers on writes, editors cannot admin', async () => {
    const owner = await createUser(app);
    const viewer = await createUser(app);
    const editor = await createUser(app);
    const outsider = await createUser(app);
    const project = await createProject(app, owner.id);
    await addMember(app, project.id, viewer.id, 'VIEWER');
    await addMember(app, project.id, editor.id, 'EDITOR');

    const base = `/api/v1/projects/${project.id}`;

    // outsider cannot read
    expect(
      (await app.inject({ method: 'GET', url: `${base}/requirements`, headers: auth(outsider.token) }))
        .statusCode,
    ).toBe(403);

    // viewer can read but not write
    expect(
      (await app.inject({ method: 'GET', url: `${base}/requirements`, headers: auth(viewer.token) }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `${base}/requirements`,
          headers: auth(viewer.token),
          payload: { title: 'nope' },
        })
      ).statusCode,
    ).toBe(403);

    // editor can write requirements but not manage members
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `${base}/requirements`,
          headers: auth(editor.token),
          payload: { title: 'ok' },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `${base}/members/${outsider.id}`,
          headers: auth(editor.token),
          payload: { role: 'VIEWER' },
        })
      ).statusCode,
    ).toBe(403);

    // owner (project admin) can manage members
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `${base}/members/${outsider.id}`,
          headers: auth(owner.token),
          payload: { role: 'VIEWER' },
        })
      ).statusCode,
    ).toBe(200);
  });

  it('global admin bypasses membership', async () => {
    const owner = await createUser(app);
    const admin = await createUser(app, { isAdmin: true });
    const project = await createProject(app, owner.id);

    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${project.id}/requirements`,
      headers: auth(admin.token),
      payload: { title: 'created by global admin' },
    });
    expect(res.statusCode).toBe(201);
  });

  it('cannot remove the last project admin', async () => {
    const owner = await createUser(app);
    const project = await createProject(app, owner.id);
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/projects/${project.id}/members/${owner.id}`,
      headers: auth(owner.token),
    });
    expect(res.statusCode).toBe(400);
  });
});
