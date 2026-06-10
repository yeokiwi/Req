import {
  Badge,
  Group,
  Paper,
  ScrollArea,
  Select,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { LINK_TYPES, LINK_TYPE_LABELS, type LinkType } from '@req/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMatrix } from '../api/hooks';

export function MatrixPage() {
  const { projectId = '' } = useParams();
  const [linkType, setLinkType] = useState<string | null>('VERIFIES');
  const { data, isLoading } = useMatrix(projectId, linkType);
  const matrix = data?.matrix;

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={3}>Traceability matrix</Title>
        <Group>
          <Select
            data={LINK_TYPES.map((t) => ({ value: t, label: LINK_TYPE_LABELS[t].forward }))}
            value={linkType}
            onChange={setLinkType}
            placeholder="All link types"
            clearable
            w={200}
          />
          {matrix && (
            <Badge size="lg" variant="light" color={matrix.coveragePercent >= 100 ? 'green' : 'orange'}>
              {matrix.coveragePercent}% covered
            </Badge>
          )}
        </Group>
      </Group>
      <Text size="sm" c="dimmed">
        Rows are link sources; columns are targets. Rows without any outgoing link are highlighted
        as gaps.
      </Text>

      {!isLoading && matrix && matrix.rows.length === 0 && (
        <Text c="dimmed">No active requirements in this project.</Text>
      )}

      {matrix && matrix.rows.length > 0 && (
        <Paper withBorder>
          <ScrollArea>
            <Table withColumnBorders stickyHeader style={{ minWidth: 600 }}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th style={{ minWidth: 220 }}>Source ↓ / Target →</Table.Th>
                  {matrix.columns.map((c) => (
                    <Table.Th key={c.id} style={{ whiteSpace: 'nowrap' }}>
                      <Tooltip label={c.title}>
                        <Text size="xs" fw={600} component={Link} to={`/projects/${projectId}/requirements/${c.key}`} c="blue">
                          {c.key}
                        </Text>
                      </Tooltip>
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {matrix.rows.map((row) => (
                  <Table.Tr
                    key={row.id}
                    style={
                      row.covered ? undefined : { background: 'var(--mantine-color-orange-0)' }
                    }
                  >
                    <Table.Td>
                      <Group gap="xs" wrap="nowrap">
                        <Text
                          size="xs"
                          fw={600}
                          component={Link}
                          to={`/projects/${projectId}/requirements/${row.key}`}
                          c="blue"
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {row.key}
                        </Text>
                        <Text size="xs" lineClamp={1}>
                          {row.title}
                        </Text>
                        {!row.covered && (
                          <Badge size="xs" color="orange" variant="light">
                            gap
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    {matrix.columns.map((col) => {
                      const cell = matrix.cells[row.id]?.[col.id];
                      return (
                        <Table.Td key={col.id} ta="center">
                          {cell ? (
                            <Tooltip label={cell.map((c) => LINK_TYPE_LABELS[c.type as LinkType].forward).join(', ')}>
                              <Text c="green" fw={700}>
                                ✓
                              </Text>
                            </Tooltip>
                          ) : null}
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea>
        </Paper>
      )}
    </Stack>
  );
}
