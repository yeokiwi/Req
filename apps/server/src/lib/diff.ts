import type { FieldDiff } from '@req/shared';

interface Snapshot {
  title: string;
  description: string;
  status: string;
  attributes: Record<string, unknown>;
}

/** Field-level diff between two requirement version snapshots. */
export function diffSnapshots(from: Snapshot, to: Snapshot): FieldDiff[] {
  const changes: FieldDiff[] = [];
  if (from.title !== to.title) changes.push({ field: 'title', from: from.title, to: to.title });
  if (from.description !== to.description) {
    changes.push({ field: 'description', from: from.description, to: to.description });
  }
  if (from.status !== to.status) {
    changes.push({ field: 'status', from: from.status, to: to.status });
  }

  const keys = new Set([...Object.keys(from.attributes), ...Object.keys(to.attributes)]);
  for (const key of [...keys].sort()) {
    const a = from.attributes[key];
    const b = to.attributes[key];
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      changes.push({ field: `attributes.${key}`, from: a ?? null, to: b ?? null });
    }
  }
  return changes;
}
