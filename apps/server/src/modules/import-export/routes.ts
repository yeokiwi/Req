import type { Prisma } from '@prisma/client';
import { REQ_STATUSES, importMappingSchema, parseReqKey } from '@req/shared';
import type { ImportRowIssue, ReqStatus } from '@req/shared';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { validateAttributes } from '../../lib/attributes.js';
import { audit } from '../../lib/audit.js';
import { requireProjectRole } from '../../lib/rbac.js';
import { badRequest, notFound } from '../../plugins/errors.js';
import { reserveKeyNumbers } from '../requirements/service.js';
import { formatReqKey } from '@req/shared';
import { suggestMapping } from './mapping.js';
import { parseUpload } from './parse.js';

interface PreparedRow {
  row: number;
  existingId: string | null;
  data: {
    title: string;
    description: string;
    status: ReqStatus;
    attributes: Record<string, unknown>;
  };
}

async function readUpload(request: FastifyRequest): Promise<{
  filename: string;
  buffer: Buffer;
  fields: Record<string, string>;
}> {
  const parts = request.parts();
  let file: { filename: string; buffer: Buffer } | null = null;
  const fields: Record<string, string> = {};
  for await (const part of parts) {
    if (part.type === 'file') {
      file = { filename: part.filename, buffer: await part.toBuffer() };
    } else {
      fields[part.fieldname] = String(part.value);
    }
  }
  if (!file) throw badRequest('No file uploaded');
  return { ...file, fields };
}

export async function importExportRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  app.post(
    '/projects/:projectId/import/preview',
    { preHandler: requireProjectRole('EDITOR') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const { filename, buffer } = await readUpload(request);
      const sheet = await parseUpload(filename, buffer);
      const defs = await app.prisma.attributeDefinition.findMany({ where: { projectId } });

      const suggested = suggestMapping(sheet.headers, defs);
      const { prepared, issues } = await prepareRows(app, projectId, sheet.rows, {
        columns: Object.fromEntries(
          Object.entries(suggested).filter(([, v]) => v !== null) as [string, string][],
        ),
        mode: 'skip-invalid',
      });

      return {
        preview: {
          columns: sheet.headers.map((header) => ({
            header,
            suggestedField: suggested[header] ?? null,
            samples: sheet.rows.slice(0, 3).map((r) => r[header] ?? ''),
          })),
          totalRows: sheet.rows.length,
          createCount: prepared.filter((p) => !p.existingId).length,
          updateCount: prepared.filter((p) => p.existingId).length,
          issues,
        },
      };
    },
  );

  app.post(
    '/projects/:projectId/import/commit',
    { preHandler: requireProjectRole('EDITOR') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const { filename, buffer, fields } = await readUpload(request);
      if (!fields.mapping) throw badRequest('Missing "mapping" form field');
      const mapping = importMappingSchema.parse(JSON.parse(fields.mapping));
      if (!Object.values(mapping.columns).includes('title')) {
        throw badRequest('Mapping must include a "title" column');
      }

      const sheet = await parseUpload(filename, buffer);
      const { prepared, issues } = await prepareRows(app, projectId, sheet.rows, mapping);
      if (mapping.mode === 'all-or-nothing' && issues.length > 0) {
        throw badRequest('Import aborted: file contains invalid rows', issues);
      }

      const project = await app.prisma.project.findUnique({ where: { id: projectId } });
      if (!project) throw notFound('Project');

      const creates = prepared.filter((p) => !p.existingId);
      const updates = prepared.filter((p) => p.existingId);
      const userId = request.authUser.id;

      let created = 0;
      let updated = 0;
      await app.prisma.$transaction(async (tx) => {
        if (creates.length > 0) {
          const firstNumber = await reserveKeyNumbers(tx, projectId, creates.length);
          for (let i = 0; i < creates.length; i++) {
            const p = creates[i]!;
            const keyNumber = firstNumber + i;
            const requirement = await tx.requirement.create({
              data: {
                projectId,
                keyNumber,
                key: formatReqKey(project.prefix, keyNumber),
                ...p.data,
                attributes: p.data.attributes as Prisma.InputJsonValue,
                currentVersion: 1,
                createdById: userId,
              },
            });
            await tx.requirementVersion.create({
              data: {
                requirementId: requirement.id,
                version: 1,
                ...p.data,
                attributes: p.data.attributes as Prisma.InputJsonValue,
                changedById: userId,
                changeNote: 'Imported',
              },
            });
            created += 1;
          }
        }

        for (const p of updates) {
          const current = await tx.requirement.findUnique({ where: { id: p.existingId! } });
          if (!current) continue;
          const noChange =
            p.data.title === current.title &&
            p.data.description === current.description &&
            p.data.status === current.status &&
            JSON.stringify(p.data.attributes) === JSON.stringify(current.attributes);
          if (noChange) continue;

          const newVersion = current.currentVersion + 1;
          await tx.requirement.update({
            where: { id: current.id },
            data: {
              ...p.data,
              attributes: p.data.attributes as Prisma.InputJsonValue,
              currentVersion: newVersion,
            },
          });
          await tx.requirementVersion.create({
            data: {
              requirementId: current.id,
              version: newVersion,
              ...p.data,
              attributes: p.data.attributes as Prisma.InputJsonValue,
              changedById: userId,
              changeNote: 'Imported',
            },
          });
          updated += 1;
        }

        await audit(tx, {
          userId,
          projectId,
          action: 'requirements.import',
          meta: { created, updated, skipped: issues.length },
        });
      });

      return { result: { created, updated, skipped: issues.length, errors: issues } };
    },
  );

  app.get(
    '/projects/:projectId/export',
    { preHandler: requireProjectRole('VIEWER') },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const q = request.query as {
        format?: string;
        status?: string;
        baselineId?: string;
        template?: string;
      };
      const format = q.format === 'csv' ? 'csv' : 'xlsx';

      const [project, defs] = await Promise.all([
        app.prisma.project.findUnique({ where: { id: projectId } }),
        app.prisma.attributeDefinition.findMany({
          where: { projectId },
          orderBy: { position: 'asc' },
        }),
      ]);
      if (!project) throw notFound('Project');

      type Row = {
        key: string;
        title: string;
        description: string;
        status: string;
        version: number;
        attributes: Record<string, unknown>;
      };
      let rows: Row[] = [];

      if (q.template === '1') {
        rows = [];
      } else if (q.baselineId) {
        const baseline = await app.prisma.baseline.findFirst({
          where: { id: q.baselineId, projectId },
          include: {
            items: {
              include: { requirement: { select: { key: true, keyNumber: true } }, requirementVersion: true },
            },
          },
        });
        if (!baseline) throw notFound('Baseline');
        rows = baseline.items
          .sort((a, b) => a.requirement.keyNumber - b.requirement.keyNumber)
          .map((item) => ({
            key: item.requirement.key,
            title: item.requirementVersion.title,
            description: item.requirementVersion.description,
            status: item.requirementVersion.status,
            version: item.requirementVersion.version,
            attributes: item.requirementVersion.attributes as Record<string, unknown>,
          }));
      } else {
        const requirements = await app.prisma.requirement.findMany({
          where: {
            projectId,
            deletedAt: null,
            ...(q.status && REQ_STATUSES.includes(q.status as ReqStatus)
              ? { status: q.status as ReqStatus }
              : {}),
          },
          orderBy: { keyNumber: 'asc' },
        });
        rows = requirements.map((r) => ({
          key: r.key,
          title: r.title,
          description: r.description,
          status: r.status,
          version: r.currentVersion,
          attributes: r.attributes as Record<string, unknown>,
        }));
      }

      const headers = ['Key', 'Title', 'Description', 'Status', 'Version', ...defs.map((d) => d.name)];
      const toCells = (r: Row) => [
        r.key,
        r.title,
        stripHtml(r.description),
        r.status,
        r.version,
        ...defs.map((d) => formatAttr(r.attributes[d.key])),
      ];
      const filenameBase = q.template === '1' ? `${project.prefix}-import-template` : `${project.prefix}-requirements`;

      if (format === 'csv') {
        const csv = Papa.unparse({ fields: headers, data: rows.map(toCells) });
        reply
          .header('content-type', 'text/csv; charset=utf-8')
          .header('content-disposition', `attachment; filename="${filenameBase}.csv"`);
        return reply.send('﻿' + csv);
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Requirements');
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true };
      for (const r of rows) sheet.addRow(toCells(r));
      sheet.columns.forEach((col, i) => {
        col.width = i === 1 ? 50 : i === 2 ? 60 : 16;
      });

      // Reference sheet documenting valid statuses and select options.
      const ref = workbook.addWorksheet('Reference');
      ref.addRow(['Valid statuses', REQ_STATUSES.join(', ')]);
      for (const d of defs) {
        if (d.options) ref.addRow([`Options for ${d.name}`, (d.options as string[]).join(', ')]);
      }

      const out = await workbook.xlsx.writeBuffer();
      reply
        .header(
          'content-type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        .header('content-disposition', `attachment; filename="${filenameBase}.xlsx"`);
      return reply.send(Buffer.from(out));
    },
  );
}

async function prepareRows(
  app: FastifyInstance,
  projectId: string,
  rows: Record<string, string>[],
  mapping: { columns: Record<string, string>; mode: string },
): Promise<{ prepared: PreparedRow[]; issues: ImportRowIssue[] }> {
  const defs = await app.prisma.attributeDefinition.findMany({ where: { projectId } });
  const existing = await app.prisma.requirement.findMany({
    where: { projectId, deletedAt: null },
    select: { id: true, key: true },
  });
  const byKey = new Map(existing.map((r) => [r.key.toUpperCase(), r.id]));

  const prepared: PreparedRow[] = [];
  const issues: ImportRowIssue[] = [];

  rows.forEach((row, index) => {
    const rowNumber = index + 2; // 1-based + header row
    let title = '';
    let description = '';
    let status: ReqStatus = 'DRAFT';
    let key: string | null = null;
    const attrs: Record<string, unknown> = {};
    const rowIssues: string[] = [];

    for (const [header, field] of Object.entries(mapping.columns)) {
      const value = (row[header] ?? '').trim();
      if (!value) continue;
      if (field === 'title') title = value;
      else if (field === 'description') description = value;
      else if (field === 'key') key = value.toUpperCase();
      else if (field === 'status') {
        const s = value.toUpperCase();
        if (REQ_STATUSES.includes(s as ReqStatus)) status = s as ReqStatus;
        else rowIssues.push(`Invalid status "${value}"`);
      } else if (field.startsWith('attr:')) {
        attrs[field.slice(5)] = value;
      }
    }

    if (!title) rowIssues.push('Missing title');

    let existingId: string | null = null;
    if (key) {
      existingId = byKey.get(key) ?? null;
      if (!existingId && parseReqKey(key)) {
        rowIssues.push(`Key "${key}" does not match an existing requirement; row would create a new one`);
        // treat as create (key column ignored) — informational only
        rowIssues.pop();
      }
    }

    let attributes: Record<string, unknown> = {};
    try {
      attributes = validateAttributes(defs, attrs);
    } catch (err) {
      const details = (err as { details?: string[] }).details;
      rowIssues.push(...(details ?? ['Invalid attributes']));
    }

    if (rowIssues.length > 0) {
      issues.push(...rowIssues.map((message) => ({ row: rowNumber, message })));
    } else {
      prepared.push({ row: rowNumber, existingId, data: { title, description, status, attributes } });
    }
  });

  return { prepared, issues };
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAttr(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value);
}
