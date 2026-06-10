import {
  ActionIcon,
  Button,
  Drawer,
  Group,
  Pagination,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconDownload, IconPlus, IconSearch } from '@tabler/icons-react';
import { REQ_STATUSES } from '@req/shared';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAttributes, useCreateRequirement, useRequirements } from '../api/hooks';
import { AttributeFields } from '../components/AttributeFields';
import { RichTextEditor } from '../components/RichTextEditor';
import { StatusBadge } from '../components/StatusBadge';
import { useProjectContext } from './ProjectLayout';

const PAGE_SIZE = 50;

export function RequirementsPage() {
  const { projectId = '' } = useParams();
  const { canEdit } = useProjectContext();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ field: string; order: 'asc' | 'desc' }>({
    field: 'key',
    order: 'asc',
  });

  const { data, isLoading } = useRequirements(projectId, {
    search: search || undefined,
    status: status ?? undefined,
    page,
    pageSize: PAGE_SIZE,
    sort: sort.field,
    order: sort.order,
  });
  const { data: attrData } = useAttributes(projectId);
  const definitions = useMemo(() => attrData?.items ?? [], [attrData]);

  const [opened, { open, close }] = useDisclosure(false);
  const createRequirement = useCreateRequirement(projectId);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newAttrs, setNewAttrs] = useState<Record<string, unknown>>({});

  const submitNew = async () => {
    if (!newTitle.trim()) {
      notifications.show({ color: 'red', message: 'Title is required' });
      return;
    }
    try {
      const res = await createRequirement.mutateAsync({
        title: newTitle.trim(),
        description: newDescription,
        status: 'DRAFT',
        attributes: newAttrs,
      });
      close();
      setNewTitle('');
      setNewDescription('');
      setNewAttrs({});
      navigate(`/projects/${projectId}/requirements/${res.requirement.key}`);
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const toggleSort = (field: string) =>
    setSort((s) =>
      s.field === field
        ? { field, order: s.order === 'asc' ? 'desc' : 'asc' }
        : { field, order: 'asc' },
    );

  const sortIndicator = (field: string) =>
    sort.field === field ? (sort.order === 'asc' ? ' ↑' : ' ↓') : '';

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={3}>Requirements</Title>
        <Group>
          <Tooltip label="Export to Excel">
            <ActionIcon
              variant="default"
              component="a"
              href={`/api/v1/projects/${projectId}/export?format=xlsx`}
              download
            >
              <IconDownload size={16} />
            </ActionIcon>
          </Tooltip>
          {canEdit && (
            <Button leftSection={<IconPlus size={16} />} onClick={open}>
              New requirement
            </Button>
          )}
        </Group>
      </Group>

      <Group>
        <TextInput
          placeholder="Search key or title…"
          leftSection={<IconSearch size={16} />}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
          w={280}
        />
        <Select
          placeholder="Any status"
          data={[...REQ_STATUSES]}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          clearable
          w={180}
        />
        <Text size="sm" c="dimmed">
          {data?.total ?? 0} requirements
        </Text>
      </Group>

      <Table highlightOnHover withTableBorder stickyHeader>
        <Table.Thead>
          <Table.Tr>
            <Table.Th style={{ cursor: 'pointer', width: 110 }} onClick={() => toggleSort('key')}>
              Key{sortIndicator('key')}
            </Table.Th>
            <Table.Th style={{ cursor: 'pointer' }} onClick={() => toggleSort('title')}>
              Title{sortIndicator('title')}
            </Table.Th>
            <Table.Th
              style={{ cursor: 'pointer', width: 130 }}
              onClick={() => toggleSort('status')}
            >
              Status{sortIndicator('status')}
            </Table.Th>
            {definitions.map((d) => (
              <Table.Th key={d.id}>{d.name}</Table.Th>
            ))}
            <Table.Th
              style={{ cursor: 'pointer', width: 100 }}
              onClick={() => toggleSort('updatedAt')}
            >
              Updated{sortIndicator('updatedAt')}
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data?.items.map((r) => (
            <Table.Tr
              key={r.id}
              style={{ cursor: 'pointer' }}
              onClick={() => navigate(`/projects/${projectId}/requirements/${r.key}`)}
            >
              <Table.Td>
                <Text size="sm" fw={600} c="blue" component={Link} to={`/projects/${projectId}/requirements/${r.key}`}>
                  {r.key}
                </Text>
              </Table.Td>
              <Table.Td>{r.title}</Table.Td>
              <Table.Td>
                <StatusBadge status={r.status} />
              </Table.Td>
              {definitions.map((d) => (
                <Table.Td key={d.id}>
                  <Text size="sm">{formatValue(r.attributes[d.key])}</Text>
                </Table.Td>
              ))}
              <Table.Td>
                <Text size="xs" c="dimmed">
                  {new Date(r.updatedAt).toLocaleDateString()}
                </Text>
              </Table.Td>
            </Table.Tr>
          ))}
          {!isLoading && data?.items.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={4 + definitions.length}>
                <Text c="dimmed" ta="center" py="lg">
                  No requirements match.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>

      {totalPages > 1 && (
        <Group justify="center">
          <Pagination total={totalPages} value={page} onChange={setPage} />
        </Group>
      )}

      <Drawer opened={opened} onClose={close} title="New requirement" position="right" size="lg">
        <Stack>
          <TextInput
            label="Title"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.currentTarget.value)}
          />
          <Text size="sm" fw={500}>
            Description
          </Text>
          <RichTextEditor value={newDescription} onChange={setNewDescription} />
          <AttributeFields
            definitions={definitions}
            values={newAttrs}
            onChange={(key, value) => setNewAttrs((a) => ({ ...a, [key]: value }))}
          />
          <Button onClick={submitNew} loading={createRequirement.isPending}>
            Create
          </Button>
        </Stack>
      </Drawer>
    </Stack>
  );
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}
