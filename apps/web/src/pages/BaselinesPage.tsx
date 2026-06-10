import {
  Button,
  Group,
  Modal,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { Link, useParams } from 'react-router-dom';
import { useBaselines, useCreateBaseline } from '../api/hooks';
import { useProjectContext } from './ProjectLayout';

export function BaselinesPage() {
  const { projectId = '' } = useParams();
  const { canEdit } = useProjectContext();
  const { data, isLoading } = useBaselines(projectId);
  const createBaseline = useCreateBaseline(projectId);
  const [opened, { open, close }] = useDisclosure(false);

  const form = useForm({ initialValues: { name: '', description: '' } });
  const submit = form.onSubmit(async (values) => {
    try {
      await createBaseline.mutateAsync(values);
      close();
      form.reset();
      notifications.show({ color: 'green', message: 'Baseline created' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={3}>Baselines</Title>
        {canEdit && (
          <Button leftSection={<IconPlus size={16} />} onClick={open}>
            New baseline
          </Button>
        )}
      </Group>
      <Text size="sm" c="dimmed">
        A baseline freezes the current version of every active requirement so you can compare or
        export it later.
      </Text>

      <Table withTableBorder highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Description</Table.Th>
            <Table.Th w={120}>Items</Table.Th>
            <Table.Th w={180}>Created</Table.Th>
            <Table.Th w={160}>By</Table.Th>
            <Table.Th w={180}>Compare</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data?.items.map((b) => (
            <Table.Tr key={b.id}>
              <Table.Td>
                <Text component={Link} to={`/projects/${projectId}/baselines/${b.id}`} c="blue" fw={600}>
                  {b.name}
                </Text>
              </Table.Td>
              <Table.Td>
                <Text size="sm" c="dimmed" lineClamp={1}>
                  {b.description}
                </Text>
              </Table.Td>
              <Table.Td>{b.itemCount}</Table.Td>
              <Table.Td>
                <Text size="sm">{new Date(b.createdAt).toLocaleString()}</Text>
              </Table.Td>
              <Table.Td>
                <Text size="sm">{b.createdBy.displayName}</Text>
              </Table.Td>
              <Table.Td>
                <Text
                  size="sm"
                  component={Link}
                  to={`/projects/${projectId}/baselines/${b.id}/compare/current`}
                  c="blue"
                >
                  vs current
                </Text>
              </Table.Td>
            </Table.Tr>
          ))}
          {!isLoading && data?.items.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={6}>
                <Text c="dimmed" ta="center" py="lg">
                  No baselines yet.
                </Text>
              </Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>

      <Modal opened={opened} onClose={close} title="New baseline">
        <form onSubmit={submit}>
          <Stack>
            <TextInput label="Name" placeholder="Release 1.0" required {...form.getInputProps('name')} />
            <Textarea label="Description" {...form.getInputProps('description')} />
            <Text size="xs" c="dimmed">
              All active (non-obsolete) requirements will be pinned at their current version.
            </Text>
            <Button type="submit" loading={createBaseline.isPending}>
              Create baseline
            </Button>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}
