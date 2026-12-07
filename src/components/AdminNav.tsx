import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';

const LINKS = [
  { to: '/admin', label: 'Dashboard' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/tickets', label: 'Tickets' },
  { to: '/admin/config', label: 'Config' },
  { to: '/admin/audit', label: 'Audit' },
  { to: '/admin/evaluation', label: 'Evaluation' },
  { to: '/admin/profile', label: 'My profile' },
];

export function AdminNav() {
  const { pathname } = useLocation();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    api.setAuth(null, null);
    signOut();
    navigate('/admin/login');
  };

  return (
    <div className="screen-head mono">
      <nav className="admin-nav">
        {LINKS.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className={`admin-link ${pathname === link.to ? 'admin-link-active' : ''}`}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Link to="/app">← workspace</Link>
        <button type="button" className="btn btn-small" onClick={handleLogout}>
          Logout
        </button>
      </div>
    </div>
  );
}
