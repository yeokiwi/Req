import {
  ActionIcon,
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Table,
  TagsInput,
  Tabs,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { ATTR_TYPES, PROJECT_ROLES } from '@req/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAttributes, useMembers, useUsers } from '../api/hooks';
import { useProjectContext } from './ProjectLayout';

export function SettingsPage() {
  const { projectId = '' } = useParams();
  return (
    <Stack>
      <Title order={3}>Project settings</Title>
      <Tabs defaultValue="general" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="general">General</Tabs.Tab>
          <Tabs.Tab value="members">Members</Tabs.Tab>
          <Tabs.Tab value="attributes">Attributes</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="general" pt="md">
          <GeneralTab projectId={projectId} />
        </Tabs.Panel>
        <Tabs.Panel value="members" pt="md">
          <MembersTab projectId={projectId} />
        </Tabs.Panel>
        <Tabs.Panel value="attributes" pt="md">
          <AttributesTab projectId={projectId} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

function GeneralTab({ projectId }: { projectId: string }) {
  const { project } = useProjectContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? '');

  const update = useMutation({
    mutationFn: () =>
      api(`/api/v1/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, description: description || null }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      notifications.show({ color: 'green', message: 'Project updated' });
    },
  });

  const remove = async () => {
    if (
      !window.confirm(
        `Delete project "${project.name}" and ALL its requirements, baselines and history? This cannot be undone.`,
      )
    )
      return;
    await api(`/api/v1/projects/${projectId}`, { method: 'DELETE' });
    navigate('/projects');
  };

  return (
    <Stack maw={520}>
      <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <TextInput label="Key prefix" value={project.prefix} disabled />
      <Textarea
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
      <Group>
        <Button onClick={() => update.mutate()} loading={update.isPending}>
          Save
        </Button>
        <Button color="red" variant="outline" onClick={remove}>
          Delete project
        </Button>
      </Group>
    </Stack>
  );
}

function MembersTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const { data: members } = useMembers(projectId);
  const { data: users } = useUsers();

  const memberIds = new Set(members?.items.map((m) => m.userId));
  const candidates = (users?.items ?? []).filter((u) => !memberIds.has(u.id));
  const [newUserId, setNewUserId] = useState<string | null>(null);
  const [newRole, setNewRole] = useState<string>('VIEWER');

  const upsert = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      api(`/api/v1/projects/${projectId}/members/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects', projectId, 'members'] }),
    onError: (err) => notifications.show({ color: 'red', message: (err as Error).message }),
  });

  const remove = useMutation({
    mutationFn: (userId: string) =>
      api(`/api/v1/projects/${projectId}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects', projectId, 'members'] }),
    onError: (err) => notifications.show({ color: 'red', message: (err as Error).message }),
  });

  return (
    <Stack maw={700}>
      <Group align="end">
        <Select
          label="Add member"
          placeholder="Select user"
          searchable
          data={candidates.map((u) => ({ value: u.id, label: `${u.displayName} (${u.email})` }))}
          value={newUserId}
          onChange={setNewUserId}
          style={{ flex: 1 }}
        />
        <Select data={[...PROJECT_ROLES]} value={newRole} onChange={(v) => v && setNewRole(v)} w={130} />
        <Button
          disabled={!newUserId}
          onClick={() => {
            if (newUserId) {
              upsert.mutate({ userId: newUserId, role: newRole });
              setNewUserId(null);
            }
          }}
        >
          Add
        </Button>
      </Group>

      <Table withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Email</Table.Th>
            <Table.Th w={150}>Role</Table.Th>
            <Table.Th w={60} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {members?.items.map((m) => (
            <Table.Tr key={m.userId}>
              <Table.Td>{m.displayName}</Table.Td>
              <Table.Td>{m.email}</Table.Td>
              <Table.Td>
                <Select
                  data={[...PROJECT_ROLES]}
                  value={m.role}
                  onChange={(v) => v && upsert.mutate({ userId: m.userId, role: v })}
                  size="xs"
                />
              </Table.Td>
              <Table.Td>
                <ActionIcon color="red" variant="subtle" onClick={() => remove.mutate(m.userId)}>
                  <IconTrash size={16} />
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

function AttributesTab({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const { data } = useAttributes(projectId);
  const [opened, { open, close }] = useDisclosure(false);

  const form = useForm({
    initialValues: {
      name: '',
      key: '',
      type: 'TEXT',
      options: [] as string[],
      required: false,
      position: 0,
    },
    validate: {
      key: (v) => (/^[a-z][a-z0-9_]*$/.test(v) ? null : 'lowercase snake_case'),
    },
  });

  const create = useMutation({
    mutationFn: (values: typeof form.values) =>
      api(`/api/v1/projects/${projectId}/attributes`, {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          options: values.options.length ? values.options : undefined,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'attributes'] });
      close();
      form.reset();
    },
    onError: (err) => notifications.show({ color: 'red', message: (err as Error).message }),
  });

  const remove = useMutation({
    mutationFn: (attrId: string) =>
      api(`/api/v1/projects/${projectId}/attributes/${attrId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects', projectId, 'attributes'] }),
  });

  const needsOptions = form.values.type === 'SELECT' || form.values.type === 'MULTI_SELECT';

  return (
    <Stack maw={700}>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Custom fields shown on every requirement in this project.
        </Text>
        <Button size="xs" leftSection={<IconPlus size={14} />} onClick={open}>
          New attribute
        </Button>
      </Group>

      <Table withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Key</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th>Options</Table.Th>
            <Table.Th w={90}>Required</Table.Th>
            <Table.Th w={60} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data?.items.map((d) => (
            <Table.Tr key={d.id}>
              <Table.Td>{d.name}</Table.Td>
              <Table.Td>
                <Text size="sm" ff="monospace">
                  {d.key}
                </Text>
              </Table.Td>
              <Table.Td>{d.type}</Table.Td>
              <Table.Td>
                <Text size="sm" c="dimmed" lineClamp={1}>
                  {d.options?.join(', ')}
                </Text>
              </Table.Td>
              <Table.Td>{d.required ? 'Yes' : ''}</Table.Td>
              <Table.Td>
                <ActionIcon
                  color="red"
                  variant="subtle"
                  onClick={() => {
                    if (window.confirm(`Delete attribute "${d.name}"?`)) remove.mutate(d.id);
                  }}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
          {data?.items.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={6}>
                <Text c="dimmed" ta="center" py="md">
                  No custom attributes defined.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>

      <Modal opened={opened} onClose={close} title="New attribute">
        <form onSubmit={form.onSubmit((values) => create.mutate(values))}>
          <Stack>
            <TextInput
              label="Name"
              required
              {...form.getInputProps('name')}
              onChange={(e) => {
                form.setFieldValue('name', e.currentTarget.value);
                if (!form.isTouched('key')) {
                  form.setFieldValue(
                    'key',
                    e.currentTarget.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '_')
                      .replace(/^_+|_+$/g, ''),
                  );
                }
              }}
            />
            <TextInput
              label="Key"
              description="Stable identifier used in import/export and the API"
              required
              {...form.getInputProps('key')}
            />
            <Select label="Type" data={[...ATTR_TYPES]} {...form.getInputProps('type')} />
            {needsOptions && (
              <TagsInput
                label="Options"
                description="Press Enter after each option"
                {...form.getInputProps('options')}
              />
            )}
            <Checkbox label="Required" {...form.getInputProps('required', { type: 'checkbox' })} />
            <NumberInput label="Position" {...form.getInputProps('position')} />
            <Button type="submit" loading={create.isPending}>
              Create
            </Button>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}
