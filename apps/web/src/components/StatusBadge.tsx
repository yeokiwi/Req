import { Badge } from '@mantine/core';
import type { ReqStatus } from '@req/shared';

const COLORS: Record<ReqStatus, string> = {
  DRAFT: 'gray',
  APPROVED: 'blue',
  IMPLEMENTED: 'violet',
  VERIFIED: 'green',
  OBSOLETE: 'red',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge color={COLORS[status as ReqStatus] ?? 'gray'} variant="light" size="sm">
      {status}
    </Badge>
  );
}
