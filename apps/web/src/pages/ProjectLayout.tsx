import { AppShell, Badge, Group, NavLink, Text, Title, UnstyledButton } from '@mantine/core';
import {
  IconArrowLeft,
  IconFileImport,
  IconLayoutGrid,
  IconList,
  IconSettings,
  IconTags,
} from '@tabler/icons-react';
import { createContext, useContext } from 'react';
import { Link, Outlet, useLocation, useParams } from 'react-router-dom';
import type { ProjectDto, ProjectRole } from '@req/shared';
import { roleAtLeast } from '@req/shared';
import { useProject } from '../api/hooks';

interface ProjectCtx {
  project: ProjectDto;
  role: ProjectRole;
  canEdit: boolean;
  canAdmin: boolean;
}

const ProjectContext = createContext<ProjectCtx | null>(null);

export function useProjectContext(): ProjectCtx {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProjectContext must be used inside ProjectLayout');
  return ctx;
}

export function ProjectLayout() {
  const { projectId = '' } = useParams();
  const location = useLocation();
  const { data, isLoading, error } = useProject(projectId);

  if (isLoading) return null;
  if (error || !data) {
    return (
      <Group p="xl">
        <Text c="red">Project not found or you do not have access.</Text>
        <UnstyledButton component={Link} to="/projects">
          <Text c="blue">Back to projects</Text>
        </UnstyledButton>
      </Group>
    );
  }

  const project = data.project;
  const role = project.myRole ?? 'VIEWER';
  const base = `/projects/${projectId}`;
  const items = [
    { to: `${base}/requirements`, label: 'Requirements', icon: IconList },
    { to: `${base}/matrix`, label: 'Traceability', icon: IconLayoutGrid },
    { to: `${base}/baselines`, label: 'Baselines', icon: IconTags },
    ...(roleAtLeast(role, 'EDITOR')
      ? [{ to: `${base}/import`, label: 'Import', icon: IconFileImport }]
      : []),
    ...(roleAtLeast(role, 'ADMIN')
      ? [{ to: `${base}/settings`, label: 'Settings', icon: IconSettings }]
      : []),
  ];

  return (
    <ProjectContext.Provider
      value={{
        project,
        role,
        canEdit: roleAtLeast(role, 'EDITOR'),
        canAdmin: roleAtLeast(role, 'ADMIN'),
      }}
    >
      <AppShell navbar={{ width: 240, breakpoint: 'sm' }} padding="md">
        <AppShell.Navbar p="xs">
          <NavLink
            component={Link}
            to="/projects"
            label="All projects"
            leftSection={<IconArrowLeft size={16} />}
          />
          <Group p="sm" gap="xs">
            <Badge variant="default">{project.prefix}</Badge>
            <Title order={5} style={{ flex: 1 }} lineClamp={1}>
              {project.name}
            </Title>
          </Group>
          {items.map((item) => (
            <NavLink
              key={item.to}
              component={Link}
              to={item.to}
              label={item.label}
              leftSection={<item.icon size={16} />}
              active={location.pathname.startsWith(item.to)}
            />
          ))}
          <Text size="xs" c="dimmed" p="sm" mt="auto">
            Your role: {role}
          </Text>
        </AppShell.Navbar>
        <AppShell.Main>
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </ProjectContext.Provider>
  );
}
