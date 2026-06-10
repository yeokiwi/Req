import type { AttributeDefinition } from '@prisma/client';

export const CORE_FIELDS = ['key', 'title', 'description', 'status'] as const;

/**
 * Suggests a column-header -> field mapping by fuzzy-matching header names
 * against core fields and the project's attribute definitions.
 * Attribute targets use the form "attr:<key>".
 */
export function suggestMapping(
  headers: string[],
  defs: AttributeDefinition[],
): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  const taken = new Set<string>();

  for (const header of headers) {
    const norm = normalize(header);
    let target: string | null = null;

    for (const field of CORE_FIELDS) {
      if (norm === field || (field === 'key' && (norm === 'id' || norm === 'reqkey'))) {
        target = field;
        break;
      }
    }
    if (!target) {
      for (const def of defs) {
        if (norm === normalize(def.name) || norm === normalize(def.key)) {
          target = `attr:${def.key}`;
          break;
        }
      }
    }
    if (target && !taken.has(target)) {
      taken.add(target);
      result[header] = target;
    } else {
      result[header] = null;
    }
  }
  return result;
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}
