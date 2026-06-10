import type { AttributeDefinition } from '@prisma/client';
import { badRequest } from '../plugins/errors.js';

/**
 * Validates and normalizes a requirement's attribute values against the
 * project's attribute definitions. Unknown keys are rejected; missing
 * required attributes are rejected; values are coerced to canonical types.
 */
export function validateAttributes(
  defs: AttributeDefinition[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const result: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const [key, raw] of Object.entries(values)) {
    const def = byKey.get(key);
    if (!def) {
      errors.push(`Unknown attribute "${key}"`);
      continue;
    }
    if (raw === null || raw === undefined || raw === '') continue; // treated as unset
    const value = coerce(def, raw, errors);
    if (value !== undefined) result[key] = value;
  }

  for (const def of defs) {
    if (def.required && result[def.key] === undefined) {
      errors.push(`Attribute "${def.name}" is required`);
    }
  }

  if (errors.length > 0) throw badRequest('Invalid attributes', errors);
  return result;
}

function coerce(def: AttributeDefinition, raw: unknown, errors: string[]): unknown {
  const options = (def.options as string[] | null) ?? [];
  switch (def.type) {
    case 'TEXT':
      if (typeof raw !== 'string') return errors.push(`"${def.name}" must be text`), undefined;
      return raw;
    case 'NUMBER': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(n)) return errors.push(`"${def.name}" must be a number`), undefined;
      return n;
    }
    case 'BOOLEAN':
      if (typeof raw === 'boolean') return raw;
      if (raw === 'true' || raw === 'yes' || raw === '1') return true;
      if (raw === 'false' || raw === 'no' || raw === '0') return false;
      return errors.push(`"${def.name}" must be true/false`), undefined;
    case 'DATE': {
      const s = String(raw);
      if (Number.isNaN(Date.parse(s)))
        return errors.push(`"${def.name}" must be a valid date`), undefined;
      return new Date(s).toISOString().slice(0, 10);
    }
    case 'SELECT': {
      const s = String(raw);
      if (!options.includes(s))
        return errors.push(`"${def.name}" must be one of: ${options.join(', ')}`), undefined;
      return s;
    }
    case 'MULTI_SELECT': {
      const arr = Array.isArray(raw) ? raw.map(String) : String(raw).split(/\s*[,;]\s*/);
      const bad = arr.filter((v) => !options.includes(v));
      if (bad.length > 0)
        return errors.push(`"${def.name}": invalid options ${bad.join(', ')}`), undefined;
      return arr;
    }
  }
}
