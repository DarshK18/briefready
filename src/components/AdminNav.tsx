import { Link, useLocation } from 'react-router-dom';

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
      <Link to="/app">← workspace</Link>
    </div>
  );
}
