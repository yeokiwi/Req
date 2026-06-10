import {
  Badge,
  Button,
  Card,
  Container,
  Group,
  Menu,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconChevronDown, IconPlus } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { useCreateProject, useProjects } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';

export function ProjectListPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading } = useProjects();
  const createProject = useCreateProject();
  const [opened, { open, close }] = useDisclosure(false);

  const form = useForm({
    initialValues: { name: '', prefix: '', description: '' },
    validate: {
      prefix: (v) =>
        /^[A-Z][A-Z0-9]*$/.test(v) ? null : 'Uppercase letters/digits, starting with a letter',
    },
  });

  const submit = form.onSubmit(async (values) => {
    try {
      const res = await createProject.mutateAsync(values);
      close();
      form.reset();
      navigate(`/projects/${res.project.id}`);
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  });

  return (
    <Container size="lg" py="xl">
      <Group justify="space-between" mb="xl">
        <Title order={2}>Projects</Title>
        <Group>
          <Button leftSection={<IconPlus size={16} />} onClick={open}>
            New project
          </Button>
          <Menu>
            <Menu.Target>
              <UnstyledButton>
                <Group gap={4}>
                  <Text size="sm">{user?.displayName}</Text>
                  <IconChevronDown size={14} />
                </Group>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              {user?.isAdmin && (
                <Menu.Item component={Link} to="/admin/users">
                  Manage users
                </Menu.Item>
              )}
              <Menu.Item onClick={() => logout()}>Sign out</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      {!isLoading && data?.items.length === 0 && (
        <Text c="dimmed">No projects yet. Create your first project to get started.</Text>
      )}

      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
        {data?.items.map((p) => (
          <Card
            key={p.id}
            withBorder
            component={Link}
            to={`/projects/${p.id}`}
            style={{ textDecoration: 'none' }}
          >
            <Group justify="space-between" mb="xs">
              <Badge variant="default">{p.prefix}</Badge>
              {p.myRole && (
                <Badge variant="light" size="sm">
                  {p.myRole}
                </Badge>
              )}
            </Group>
            <Text fw={600}>{p.name}</Text>
            <Text size="sm" c="dimmed" lineClamp={2}>
              {p.description || 'No description'}
            </Text>
            <Text size="xs" c="dimmed" mt="sm">
              {p.requirementCount ?? 0} requirements
            </Text>
          </Card>
        ))}
      </SimpleGrid>

      <Modal opened={opened} onClose={close} title="New project">
        <form onSubmit={submit}>
          <Stack>
            <TextInput label="Name" required {...form.getInputProps('name')} />
            <TextInput
              label="Key prefix"
              description='Used in requirement keys, e.g. "REQ" gives REQ-001'
              required
              {...form.getInputProps('prefix')}
              onChange={(e) => form.setFieldValue('prefix', e.currentTarget.value.toUpperCase())}
            />
            <Textarea label="Description" {...form.getInputProps('description')} />
            <Button type="submit" loading={createProject.isPending}>
              Create
            </Button>
          </Stack>
        </form>
      </Modal>
    </Container>
  );
}
