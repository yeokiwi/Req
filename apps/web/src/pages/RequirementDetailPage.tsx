import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft, IconTrash } from '@tabler/icons-react';
import {
  LINK_TYPES,
  LINK_TYPE_LABELS,
  REQ_STATUSES,
  STATUS_TRANSITIONS,
  type LinkType,
  type ReqStatus,
} from '@req/shared';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  useAttributes,
  useCreateLink,
  useDeleteLink,
  useDeleteRequirement,
  useRequirement,
  useRequirementLinks,
  useRequirements,
  useUpdateRequirement,
  useVersionDiff,
  useVersions,
} from '../api/hooks';
import { AttributeFields } from '../components/AttributeFields';
import { RichTextEditor } from '../components/RichTextEditor';
import { StatusBadge } from '../components/StatusBadge';
import { useProjectContext } from './ProjectLayout';

export function RequirementDetailPage() {
  const { projectId = '', reqKey = '' } = useParams();
  const { canEdit } = useProjectContext();
  const navigate = useNavigate();

  const { data, isLoading } = useRequirement(projectId, reqKey);
  const { data: attrData } = useAttributes(projectId);
  const updateRequirement = useUpdateRequirement(projectId);
  const deleteRequirement = useDeleteRequirement(projectId);

  const requirement = data?.requirement;
  const definitions = attrData?.items ?? [];

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [changeNote, setChangeNote] = useState('');

  useEffect(() => {
    if (requirement) {
      setTitle(requirement.title);
      setDescription(requirement.description);
      setAttributes(requirement.attributes);
    }
  }, [requirement]);

  if (isLoading) return null;
  if (!requirement) {
    return (
      <Text c="red" p="md">
        Requirement not found.
      </Text>
    );
  }

  const dirty =
    title !== requirement.title ||
    description !== requirement.description ||
    JSON.stringify(attributes) !== JSON.stringify(requirement.attributes);

  const save = async () => {
    try {
      await updateRequirement.mutateAsync({
        idOrKey: requirement.key,
        title,
        description,
        attributes,
        ...(changeNote ? { changeNote } : {}),
      });
      setChangeNote('');
      notifications.show({ color: 'green', message: 'Saved as new version' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const changeStatus = async (status: ReqStatus) => {
    try {
      await updateRequirement.mutateAsync({ idOrKey: requirement.key, status });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${requirement.key}? History and baselines are preserved.`)) return;
    await deleteRequirement.mutateAsync(requirement.key);
    navigate(`/projects/${projectId}/requirements`);
  };

  const allowedStatuses = [
    requirement.status,
    ...STATUS_TRANSITIONS[requirement.status as ReqStatus],
  ];

  return (
    <Stack>
      <Group justify="space-between">
        <Group>
          <ActionIcon
            variant="subtle"
            component={Link}
            to={`/projects/${projectId}/requirements`}
          >
            <IconArrowLeft size={18} />
          </ActionIcon>
          <Badge size="lg" variant="default">
            {requirement.key}
          </Badge>
          <Title order={4}>{requirement.title}</Title>
        </Group>
        <Group>
          <Text size="sm" c="dimmed">
            v{requirement.currentVersion}
          </Text>
          {canEdit ? (
            <Select
              data={REQ_STATUSES.map((s) => ({
                value: s,
                label: s,
                disabled: !allowedStatuses.includes(s),
              }))}
              value={requirement.status}
              onChange={(v) => v && v !== requirement.status && changeStatus(v as ReqStatus)}
              w={160}
            />
          ) : (
            <StatusBadge status={requirement.status} />
          )}
          {canEdit && (
            <Tooltip label="Delete requirement">
              <ActionIcon color="red" variant="subtle" onClick={remove}>
                <IconTrash size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      <Tabs defaultValue="details" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="details">Details</Tabs.Tab>
          <Tabs.Tab value="links">Links</Tabs.Tab>
          <Tabs.Tab value="history">History</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="details" pt="md">
          <Stack maw={900}>
            <TextInput
              label="Title"
              value={title}
              onChange={(e) => setTitle(e.currentTarget.value)}
              disabled={!canEdit}
            />
            <Text size="sm" fw={500}>
              Description
            </Text>
            <RichTextEditor value={description} onChange={setDescription} editable={canEdit} />
            <AttributeFields
              definitions={definitions}
              values={attributes}
              onChange={(key, value) => setAttributes((a) => ({ ...a, [key]: value }))}
              disabled={!canEdit}
            />
            {canEdit && (
              <Group>
                <TextInput
                  placeholder="Change note (optional)"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.currentTarget.value)}
                  style={{ flex: 1 }}
                />
                <Button onClick={save} disabled={!dirty} loading={updateRequirement.isPending}>
                  Save new version
                </Button>
              </Group>
            )}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="links" pt="md">
          <LinksTab projectId={projectId} requirementId={requirement.id} reqKey={requirement.key} />
        </Tabs.Panel>

        <Tabs.Panel value="history" pt="md">
          <HistoryTab projectId={projectId} reqKey={requirement.key} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

function LinksTab({
  projectId,
  requirementId,
  reqKey,
}: {
  projectId: string;
  requirementId: string;
  reqKey: string;
}) {
  const { canEdit } = useProjectContext();
  const { data } = useRequirementLinks(projectId, reqKey);
  const createLink = useCreateLink(projectId);
  const deleteLink = useDeleteLink(projectId);

  const [type, setType] = useState<LinkType>('RELATES_TO');
  const [targetSearch, setTargetSearch] = useState('');
  const [targetId, setTargetId] = useState<string | null>(null);
  const { data: candidates } = useRequirements(projectId, {
    search: targetSearch || undefined,
    pageSize: 20,
  });

  const options = useMemo(
    () =>
      (candidates?.items ?? [])
        .filter((r) => r.id !== requirementId)
        .map((r) => ({ value: r.id, label: `${r.key} — ${r.title}` })),
    [candidates, requirementId],
  );

  const add = async () => {
    if (!targetId) return;
    try {
      await createLink.mutateAsync({ sourceId: requirementId, targetId, type });
      setTargetId(null);
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const outgoing = (data?.items ?? []).filter((l) => l.source.id === requirementId);
  const incoming = (data?.items ?? []).filter((l) => l.target.id === requirementId);

  return (
    <Stack maw={900}>
      {canEdit && (
        <Group align="end">
          <Select
            label="Link type"
            data={LINK_TYPES.map((t) => ({ value: t, label: LINK_TYPE_LABELS[t].forward }))}
            value={type}
            onChange={(v) => v && setType(v as LinkType)}
            w={180}
          />
          <Select
            label="Target requirement"
            placeholder="Search…"
            searchable
            data={options}
            searchValue={targetSearch}
            onSearchChange={setTargetSearch}
            value={targetId}
            onChange={setTargetId}
            style={{ flex: 1 }}
          />
          <Button onClick={add} loading={createLink.isPending} disabled={!targetId}>
            Add link
          </Button>
        </Group>
      )}

      <LinkList
        title="Outgoing"
        links={outgoing}
        projectId={projectId}
        direction="forward"
        onDelete={canEdit ? (id) => deleteLink.mutate(id) : undefined}
      />
      <LinkList
        title="Incoming"
        links={incoming}
        projectId={projectId}
        direction="reverse"
        onDelete={canEdit ? (id) => deleteLink.mutate(id) : undefined}
      />
    </Stack>
  );
}

function LinkList({
  title,
  links,
  projectId,
  direction,
  onDelete,
}: {
  title: string;
  links: import('@req/shared').LinkDto[];
  projectId: string;
  direction: 'forward' | 'reverse';
  onDelete?: (linkId: string) => void;
}) {
  return (
    <Stack gap="xs">
      <Text fw={600}>{title}</Text>
      {links.length === 0 && (
        <Text size="sm" c="dimmed">
          None
        </Text>
      )}
      {links.map((l) => {
        const other = direction === 'forward' ? l.target : l.source;
        return (
          <Group key={l.id} gap="xs">
            <Badge variant="light">{LINK_TYPE_LABELS[l.type][direction]}</Badge>
            <Anchor
              component={Link}
              to={`/projects/${projectId}/requirements/${other.key}`}
              size="sm"
            >
              {other.key}
            </Anchor>
            <Text size="sm" style={{ flex: 1 }} lineClamp={1}>
              {other.title}
            </Text>
            <StatusBadge status={other.status} />
            {onDelete && (
              <ActionIcon size="sm" variant="subtle" color="red" onClick={() => onDelete(l.id)}>
                <IconTrash size={14} />
              </ActionIcon>
            )}
          </Group>
        );
      })}
    </Stack>
  );
}

function HistoryTab({ projectId, reqKey }: { projectId: string; reqKey: string }) {
  const { data } = useVersions(projectId, reqKey);
  const versions = data?.items ?? [];
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const { data: diffData } = useVersionDiff(projectId, reqKey, from, to);

  return (
    <Stack maw={900}>
      <Group>
        <Select
          label="Compare from"
          data={versions.map((v) => ({ value: String(v.version), label: `v${v.version}` }))}
          value={from === null ? null : String(from)}
          onChange={(v) => setFrom(v ? parseInt(v, 10) : null)}
          w={140}
        />
        <Select
          label="to"
          data={versions.map((v) => ({ value: String(v.version), label: `v${v.version}` }))}
          value={to === null ? null : String(to)}
          onChange={(v) => setTo(v ? parseInt(v, 10) : null)}
          w={140}
        />
      </Group>

      {diffData && (
        <Table withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={180}>Field</Table.Th>
              <Table.Th>From v{diffData.diff.fromVersion}</Table.Th>
              <Table.Th>To v{diffData.diff.toVersion}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {diffData.diff.changes.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={3}>
                  <Text c="dimmed" ta="center">
                    No differences
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {diffData.diff.changes.map((c) => (
              <Table.Tr key={c.field}>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {c.field}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <DiffCell value={c.from} html={c.field === 'description'} tone="from" />
                </Table.Td>
                <Table.Td>
                  <DiffCell value={c.to} html={c.field === 'description'} tone="to" />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}

      <Table withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={80}>Version</Table.Th>
            <Table.Th>Title</Table.Th>
            <Table.Th w={120}>Status</Table.Th>
            <Table.Th w={180}>Changed by</Table.Th>
            <Table.Th w={170}>When</Table.Th>
            <Table.Th>Note</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {versions.map((v) => (
            <Table.Tr key={v.id}>
              <Table.Td>v{v.version}</Table.Td>
              <Table.Td>{v.title}</Table.Td>
              <Table.Td>
                <StatusBadge status={v.status} />
              </Table.Td>
              <Table.Td>{v.changedBy.displayName}</Table.Td>
              <Table.Td>
                <Text size="xs">{new Date(v.changedAt).toLocaleString()}</Text>
              </Table.Td>
              <Table.Td>
                <Text size="sm" c="dimmed">
                  {v.changeNote}
                </Text>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

function DiffCell({ value, html, tone }: { value: unknown; html: boolean; tone: 'from' | 'to' }) {
  const bg = tone === 'from' ? 'var(--mantine-color-red-0)' : 'var(--mantine-color-green-0)';
  const text =
    value === null || value === undefined
      ? ''
      : Array.isArray(value)
        ? value.join(', ')
        : String(value);
  if (html) {
    return (
      <div
        style={{ background: bg, padding: 6, borderRadius: 4, fontSize: 13 }}
        // version snapshots originate from our own sanitized editor content
        dangerouslySetInnerHTML={{ __html: text }}
      />
    );
  }
  return (
    <Text size="sm" style={{ background: bg, padding: 6, borderRadius: 4 }}>
      {text}
    </Text>
  );
}
