import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RequireAuth } from './auth/AuthContext';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { BaselineComparePage } from './pages/BaselineComparePage';
import { BaselineDetailPage } from './pages/BaselineDetailPage';
import { BaselinesPage } from './pages/BaselinesPage';
import { ImportPage } from './pages/ImportPage';
import { LoginPage } from './pages/LoginPage';
import { MatrixPage } from './pages/MatrixPage';
import { ProjectLayout } from './pages/ProjectLayout';
import { ProjectListPage } from './pages/ProjectListPage';
import { RegisterPage } from './pages/RegisterPage';
import { RequirementDetailPage } from './pages/RequirementDetailPage';
import { RequirementsPage } from './pages/RequirementsPage';
import { SettingsPage } from './pages/SettingsPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    path: '/',
    element: <RequireAuth><Navigate to="/projects" replace /></RequireAuth>,
  },
  {
    path: '/projects',
    element: <RequireAuth><ProjectListPage /></RequireAuth>,
  },
  {
    path: '/admin/users',
    element: <RequireAuth><AdminUsersPage /></RequireAuth>,
  },
  {
    path: '/projects/:projectId',
    element: <RequireAuth><ProjectLayout /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="requirements" replace /> },
      { path: 'requirements', element: <RequirementsPage /> },
      { path: 'requirements/:reqKey', element: <RequirementDetailPage /> },
      { path: 'matrix', element: <MatrixPage /> },
      { path: 'baselines', element: <BaselinesPage /> },
      { path: 'baselines/:baselineId', element: <BaselineDetailPage /> },
      { path: 'baselines/:baselineId/compare/:otherId', element: <BaselineComparePage /> },
      { path: 'import', element: <ImportPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
]);
