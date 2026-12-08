import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './state/auth';
import { ServerStatusPage } from './components/ServerStatusPage';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import Register from './pages/Register';
import AdminLogin from './pages/AdminLogin';
import ChangePassword from './pages/ChangePassword';
import Workspace from './pages/Workspace';
import ProfilePage from './pages/Profile';
import AdminDashboard from './pages/admin/Dashboard';
import AdminUsers from './pages/admin/Users';
import AdminUserDetail from './pages/admin/UserDetail';
import AdminAudit from './pages/admin/Audit';
import Evaluation from './pages/admin/Evaluation';
import AdminConfig from './pages/admin/Config';
import AdminTickets from './pages/admin/Tickets';
import DocsPage from './pages/DocsPage';

function Loading() {
  const { retryConnection } = useAuth();
  return <ServerStatusPage mode="loading" onRetry={retryConnection} />;
}

function RequireSession() {
  const { user, loading, retryConnection } = useAuth();
  const { pathname } = useLocation();
  const [restoreDone, setRestoreDone] = useState(false);

  useEffect(() => {
    if (user || loading || restoreDone) return;
    let cancelled = false;
    void retryConnection().finally(() => {
      if (!cancelled) setRestoreDone(true);
    });
    return () => {
      cancelled = true;
    };
  }, [user, loading, restoreDone, retryConnection]);

  if (loading || (!user && !restoreDone)) return <Loading />;
  if (!user) {
    return (
      <ServerStatusPage
        mode="down"
        errorMessage="Unable to establish an active workspace session."
        errorPath="/api/session"
        onRetry={retryConnection}
      />
    );
  }
  if (user.must_change_password && pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
}

function RequireRegisteredUser() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <Loading />;
  if (!user || user.is_guest) return <Navigate to="/login" replace />;
  if (user.must_change_password && pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return <Outlet />;
}

function RequireAdmin() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user || user.is_guest) return <Navigate to="/admin/login" replace />;
  if (user.must_change_password) return <Navigate to="/change-password" replace />;
  if (user.role !== 'admin') return <Navigate to="/app" replace />;
  return <Outlet />;
}

export default function App() {
  const { serverDown, retryConnection } = useAuth();

  if (serverDown) {
    return (
      <ServerStatusPage
        mode="down"
        errorStatus={serverDown.status}
        errorMessage={serverDown.message}
        errorPath={serverDown.path || '/api/session'}
        onRetry={retryConnection}
      />
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/register" element={<Register />} />
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/status" element={<ServerStatusPage preview onRetry={retryConnection} />} />
      <Route path="/docs" element={<DocsPage />} />

      {/* Direct judge & workspace access without forcing sign-in */}
      <Route element={<RequireSession />}>
        <Route path="/" element={<Workspace />} />
        <Route path="/app" element={<Workspace />} />
      </Route>

      <Route element={<RequireRegisteredUser />}>
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="/profile" element={<ProfilePage variant="user" />} />
      </Route>

      <Route element={<RequireAdmin />}>
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/users/:id" element={<AdminUserDetail />} />
        <Route path="/admin/tickets" element={<AdminTickets />} />
        <Route path="/admin/profile" element={<ProfilePage variant="admin" />} />
        <Route path="/admin/config" element={<AdminConfig />} />
        <Route path="/admin/audit" element={<AdminAudit />} />
        <Route path="/admin/evaluation" element={<Evaluation />} />
      </Route>

      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}
