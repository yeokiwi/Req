import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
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
  await app.inject({
    method: 'POST',
    url: `${base}/attributes`,
    headers: auth(token),
    payload: { name: 'Priority', key: 'priority', type: 'SELECT', options: ['High', 'Low'] },
  });
});

function multipart(
  body: { filename: string; content: Buffer | string },
  fields: Record<string, string> = {},
) {
  const boundary = '----testboundary';
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\ncontent-disposition: form-data; name="file"; filename="${body.filename}"\r\ncontent-type: application/octet-stream\r\n\r\n`,
    ),
  );
  parts.push(Buffer.isBuffer(body.content) ? body.content : Buffer.from(body.content));
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(parts),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

describe('import', () => {
  it('previews a csv with suggested mapping and validation issues', async () => {
    const csv = 'Title,Status,Priority\nGood row,DRAFT,High\n,APPROVED,Low\nBad status,NOPE,High\n';
    const { payload, headers } = multipart({ filename: 'import.csv', content: csv });
    const res = await app.inject({
      method: 'POST',
      url: `${base}/import/preview`,
      headers: { ...auth(token), ...headers },
      payload,
    });
    expect(res.statusCode).toBe(200);
    const preview = res.json().preview;
    expect(preview.totalRows).toBe(3);
    expect(preview.createCount).toBe(1);
    expect(preview.issues.length).toBe(2);
    const mapping = Object.fromEntries(
      preview.columns.map((c: { header: string; suggestedField: string }) => [
        c.header,
        c.suggestedField,
      ]),
    );
    expect(mapping).toEqual({ Title: 'title', Status: 'status', Priority: 'attr:priority' });
  });

  it('commits creates and updates via key matching', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `${base}/requirements`,
      headers: auth(token),
      payload: { title: 'existing' },
    });
    const key = created.json().requirement.key;

    const csv = `Key,Title,Status\n${key},existing retitled,APPROVED\n,brand new,DRAFT\n`;
    const mapping = JSON.stringify({
      columns: { Key: 'key', Title: 'title', Status: 'status' },
      mode: 'skip-invalid',
    });
    const { payload, headers } = multipart({ filename: 'import.csv', content: csv }, { mapping });
    const res = await app.inject({
      method: 'POST',
      url: `${base}/import/commit`,
      headers: { ...auth(token), ...headers },
      payload,
    });
    expect(res.json().result).toMatchObject({ created: 1, updated: 1, skipped: 0 });

    const updated = await app.inject({
      method: 'GET',
      url: `${base}/requirements/${key}`,
      headers: auth(token),
    });
    expect(updated.json().requirement.title).toBe('existing retitled');
    expect(updated.json().requirement.currentVersion).toBe(2);
  });

  it('all-or-nothing mode aborts on any invalid row', async () => {
    const csv = 'Title\nok\n\n';
    const mapping = JSON.stringify({ columns: { Title: 'title' }, mode: 'all-or-nothing' });
    // a row with empty title -> invalid; note papaparse greedy skip drops fully empty lines,
    // so craft an invalid row via missing required attribute instead
    await app.inject({
      method: 'POST',
      url: `${base}/attributes`,
      headers: auth(token),
      payload: { name: 'Owner', key: 'owner', type: 'TEXT', required: true },
    });
    const { payload, headers } = multipart({ filename: 'import.csv', content: csv }, { mapping });
    const res = await app.inject({
      method: 'POST',
      url: `${base}/import/commit`,
      headers: { ...auth(token), ...headers },
      payload,
    });
    expect(res.statusCode).toBe(400);
    const list = await app.inject({
      method: 'GET',
      url: `${base}/requirements`,
      headers: auth(token),
    });
    expect(list.json().total).toBe(0);
  });

  it('imports xlsx files', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('S');
    sheet.addRow(['Title', 'Priority']);
    sheet.addRow(['from excel', 'High']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const mapping = JSON.stringify({
      columns: { Title: 'title', Priority: 'attr:priority' },
      mode: 'skip-invalid',
    });
    const { payload, headers } = multipart({ filename: 'import.xlsx', content: buffer }, { mapping });
    const res = await app.inject({
      method: 'POST',
      url: `${base}/import/commit`,
      headers: { ...auth(token), ...headers },
      payload,
    });
    expect(res.json().result.created).toBe(1);
  });
});

describe('export', () => {
  it('exports csv with attribute columns', async () => {
    await app.inject({
      method: 'POST',
      url: `${base}/requirements`,
      headers: auth(token),
      payload: { title: 'exported', attributes: { priority: 'High' } },
    });
    const res = await app.inject({
      method: 'GET',
      url: `${base}/export?format=csv`,
      headers: auth(token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body).toContain('REQ-001');
    expect(res.body).toContain('Priority');
    expect(res.body).toContain('High');
  });

  it('exports a baseline snapshot, not live state', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `${base}/requirements`,
      headers: auth(token),
      payload: { title: 'frozen title' },
    });
    const baseline = await app.inject({
      method: 'POST',
      url: `${base}/baselines`,
      headers: auth(token),
      payload: { name: 'B1' },
    });
    await app.inject({
      method: 'PATCH',
      url: `${base}/requirements/${created.json().requirement.id}`,
      headers: auth(token),
      payload: { title: 'live title' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `${base}/export?format=csv&baselineId=${baseline.json().baseline.id}`,
      headers: auth(token),
    });
    expect(res.body).toContain('frozen title');
    expect(res.body).not.toContain('live title');
  });

  it('exports an xlsx workbook that round-trips', async () => {
    await app.inject({
      method: 'POST',
      url: `${base}/requirements`,
      headers: auth(token),
      payload: { title: 'xlsx row' },
    });
    const res = await app.inject({
      method: 'GET',
      url: `${base}/export?format=xlsx`,
      headers: auth(token),
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet('Requirements')!;
    expect(sheet.getRow(2).getCell(2).value).toBe('xlsx row');
  });
});
