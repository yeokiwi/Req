import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import { IconArrowLeft, IconDownload } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useBaseline, useBaselines } from '../api/hooks';
import { StatusBadge } from '../components/StatusBadge';

export function BaselineDetailPage() {
  const { projectId = '', baselineId = '' } = useParams();
  const navigate = useNavigate();
  const { data, isLoading } = useBaseline(projectId, baselineId);
  const { data: allBaselines } = useBaselines(projectId);
  const [compareTarget, setCompareTarget] = useState<string | null>(null);

  if (isLoading) return null;
  if (!data) return <Text c="red">Baseline not found.</Text>;

  const others = (allBaselines?.items ?? []).filter((b) => b.id !== baselineId);

  return (
    <Stack>
      <Group justify="space-between">
        <Group>
          <ActionIcon variant="subtle" component={Link} to={`/projects/${projectId}/baselines`}>
            <IconArrowLeft size={18} />
          </ActionIcon>
          <Title order={3}>{data.baseline.name}</Title>
          <Badge variant="light">{data.items.length} requirements</Badge>
        </Group>
        <Group>
          <Tooltip label="Export this baseline to Excel">
            <Button
              variant="default"
              leftSection={<IconDownload size={16} />}
              component="a"
              href={`/api/v1/projects/${projectId}/export?format=xlsx&baselineId=${baselineId}`}
              download
            >
              Export
            </Button>
          </Tooltip>
          <Select
            placeholder="Compare with…"
            data={[
              { value: 'current', label: 'Current state' },
              ...others.map((b) => ({ value: b.id, label: b.name })),
            ]}
            value={compareTarget}
            onChange={setCompareTarget}
            w={200}
          />
          <Button
            disabled={!compareTarget}
            onClick={() =>
              navigate(`/projects/${projectId}/baselines/${baselineId}/compare/${compareTarget}`)
            }
          >
            Compare
          </Button>
        </Group>
      </Group>
      <Text size="sm" c="dimmed">
        Frozen snapshot created {new Date(data.baseline.createdAt).toLocaleString()} by{' '}
        {data.baseline.createdBy.displayName}.
        {data.baseline.description ? ` — ${data.baseline.description}` : ''}
      </Text>

      <Table withTableBorder highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={110}>Key</Table.Th>
            <Table.Th>Title</Table.Th>
            <Table.Th w={130}>Status</Table.Th>
            <Table.Th w={90}>Version</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.items.map((item) => (
            <Table.Tr key={item.requirementId}>
              <Table.Td>
                <Text
                  size="sm"
                  fw={600}
                  c="blue"
                  component={Link}
                  to={`/projects/${projectId}/requirements/${item.key}`}
                >
                  {item.key}
                </Text>
              </Table.Td>
              <Table.Td>{item.title}</Table.Td>
              <Table.Td>
                <StatusBadge status={item.status} />
              </Table.Td>
              <Table.Td>v{item.version}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}
