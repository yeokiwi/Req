import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { badRequest } from '../../plugins/errors.js';

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
}

/** Parses an uploaded xlsx or csv buffer into headers + string-valued rows. */
export async function parseUpload(filename: string, buffer: Buffer): Promise<ParsedSheet> {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv')) return parseCsv(buffer);
  if (lower.endsWith('.xlsx')) return parseXlsx(buffer);
  throw badRequest('Unsupported file type; upload .xlsx or .csv');
}

function parseCsv(buffer: Buffer): ParsedSheet {
  const text = buffer.toString('utf8').replace(/^﻿/, '');
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });
  if (result.errors.some((e) => e.type === 'Delimiter')) {
    throw badRequest('Could not parse CSV file');
  }
  const headers = (result.meta.fields ?? []).filter((h) => h.length > 0);
  return { headers, rows: result.data };
}

async function parseXlsx(buffer: Buffer): Promise<ParsedSheet> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw badRequest('Could not parse xlsx file');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw badRequest('Workbook has no sheets');

  const headers: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    headers[col - 1] = cellText(cell.value).trim();
  });

  const rows: Record<string, string>[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const record: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((header, i) => {
      if (!header) return;
      const text = cellText(row.getCell(i + 1).value).trim();
      record[header] = text;
      if (text) hasValue = true;
    });
    if (hasValue) rows.push(record);
  });

  return { headers: headers.filter(Boolean), rows };
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('text' in value) return String(value.text);
    if ('result' in value) return value.result === undefined ? '' : String(value.result);
    if ('error' in value) return '';
  }
  return String(value);
}
