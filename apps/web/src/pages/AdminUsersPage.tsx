import {
  ActionIcon,
  Button,
  Checkbox,
  Container,
  Group,
  Modal,
  PasswordInput,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useUsers } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const { data } = useUsers();
  const [opened, { open, close }] = useDisclosure(false);

  const form = useForm({
    initialValues: { displayName: '', email: '', password: '' },
    validate: { password: (v) => (v.length < 8 ? 'At least 8 characters' : null) },
  });

  const create = useMutation({
    mutationFn: (values: typeof form.values) =>
      api('/api/v1/users', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      close();
      form.reset();
    },
    onError: (err) => notifications.show({ color: 'red', message: (err as Error).message }),
  });

  const setAdmin = useMutation({
    mutationFn: ({ userId, isAdmin }: { userId: string; isAdmin: boolean }) =>
      api(`/api/v1/users/${userId}`, { method: 'PATCH', body: JSON.stringify({ isAdmin }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
    onError: (err) => notifications.show({ color: 'red', message: (err as Error).message }),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => api(`/api/v1/users/${userId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
    onError: (err) => notifications.show({ color: 'red', message: (err as Error).message }),
  });

  if (!me?.isAdmin) {
    return (
      <Container py="xl">
        <Text c="red">Admin access required.</Text>
      </Container>
    );
  }

  return (
    <Container size="md" py="xl">
      <Group justify="space-between" mb="lg">
        <Group>
          <ActionIcon variant="subtle" component={Link} to="/projects">
            <IconArrowLeft size={18} />
          </ActionIcon>
          <Title order={3}>Users</Title>
        </Group>
        <Button leftSection={<IconPlus size={16} />} onClick={open}>
          New user
        </Button>
      </Group>

      <Table withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Email</Table.Th>
            <Table.Th w={120}>Global admin</Table.Th>
            <Table.Th w={60} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data?.items.map((u) => (
            <Table.Tr key={u.id}>
              <Table.Td>{u.displayName}</Table.Td>
              <Table.Td>{u.email}</Table.Td>
              <Table.Td>
                <Checkbox
                  checked={u.isAdmin}
                  disabled={u.id === me.id}
                  onChange={(e) =>
                    setAdmin.mutate({ userId: u.id, isAdmin: e.currentTarget.checked })
                  }
                />
              </Table.Td>
              <Table.Td>
                {u.id !== me.id && (
                  <ActionIcon
                    color="red"
                    variant="subtle"
                    onClick={() => {
                      if (window.confirm(`Delete user ${u.email}?`)) remove.mutate(u.id);
                    }}
                  >
                    <IconTrash size={16} />
                  </ActionIcon>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>

      <Modal opened={opened} onClose={close} title="New user">
        <form onSubmit={form.onSubmit((values) => create.mutate(values))}>
          <Stack>
            <TextInput label="Name" required {...form.getInputProps('displayName')} />
            <TextInput label="Email" required {...form.getInputProps('email')} />
            <PasswordInput label="Password" required {...form.getInputProps('password')} />
            <Button type="submit" loading={create.isPending}>
              Create
            </Button>
          </Stack>
        </form>
      </Modal>
    </Container>
  );
}
