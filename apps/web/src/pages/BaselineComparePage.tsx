import { ActionIcon, Badge, Group, Stack, Table, Text, Title } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import { Link, useParams } from 'react-router-dom';
import type { BaselineCompareEntry } from '@req/shared';
import { useBaseline, useBaselineCompare, useBaselines } from '../api/hooks';

export function BaselineComparePage() {
  const { projectId = '', baselineId = '', otherId = '' } = useParams();
  const { data: baselineData } = useBaseline(projectId, baselineId);
  const { data: allBaselines } = useBaselines(projectId);
  const { data, isLoading } = useBaselineCompare(projectId, baselineId, otherId);

  if (isLoading || !data) return null;
  const compare = data.compare;

  const otherName =
    otherId === 'current'
      ? 'current state'
      : (allBaselines?.items.find((b) => b.id === otherId)?.name ?? 'other baseline');

  return (
    <Stack>
      <Group>
        <ActionIcon
          variant="subtle"
          component={Link}
          to={`/projects/${projectId}/baselines/${baselineId}`}
        >
          <IconArrowLeft size={18} />
        </ActionIcon>
        <Title order={3}>
          {baselineData?.baseline.name ?? 'Baseline'} → {otherName}
        </Title>
      </Group>
      <Group>
        <Badge color="green" variant="light">
          {compare.added.length} added
        </Badge>
        <Badge color="red" variant="light">
          {compare.removed.length} removed
        </Badge>
        <Badge color="yellow" variant="light">
          {compare.changed.length} changed
        </Badge>
        <Badge color="gray" variant="light">
          {compare.unchangedCount} unchanged
        </Badge>
      </Group>

      <Section
        title="Changed"
        entries={compare.changed}
        projectId={projectId}
        render={(e) => `v${e.fromVersion} → v${e.toVersion}`}
        color="yellow"
      />
      <Section
        title="Added"
        entries={compare.added}
        projectId={projectId}
        render={(e) => (e.toVersion ? `v${e.toVersion}` : '')}
        color="green"
      />
      <Section
        title="Removed"
        entries={compare.removed}
        projectId={projectId}
        render={(e) => (e.fromVersion ? `v${e.fromVersion}` : '')}
        color="red"
      />
    </Stack>
  );
}

function Section({
  title,
  entries,
  projectId,
  render,
  color,
}: {
  title: string;
  entries: BaselineCompareEntry[];
  projectId: string;
  render: (e: BaselineCompareEntry) => string;
  color: string;
}) {
  if (entries.length === 0) return null;
  return (
    <Stack gap="xs">
      <Title order={5}>{title}</Title>
      <Table withTableBorder>
        <Table.Tbody>
          {entries.map((e) => (
            <Table.Tr key={e.requirementId}>
              <Table.Td w={110}>
                <Text
                  size="sm"
                  fw={600}
                  c="blue"
                  component={Link}
                  to={`/projects/${projectId}/requirements/${e.key}`}
                >
                  {e.key}
                </Text>
              </Table.Td>
              <Table.Td>{e.title}</Table.Td>
              <Table.Td w={140}>
                <Badge color={color} variant="light">
                  {render(e)}
                </Badge>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}
