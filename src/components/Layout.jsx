import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  Briefcase,
  FileSpreadsheet,
  Wallet,
  HandCoins,
  Settings,
  Sprout,
  Menu,
  X,
  LogOut,
  Calendar,
  MapPinned,
  FileText,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatDisplayDate, toISODate } from '../utils/dateUtils';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/labourers', label: 'Labour Management', icon: Users },
  { to: '/lands', label: 'Land Management', icon: MapPinned },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/attendance', label: 'Daily Attendance', icon: CalendarCheck },
  { to: '/work-management', label: 'Work Management', icon: Briefcase },
  { to: '/weekly-reports', label: 'Weekly Reports', icon: FileSpreadsheet },
  { to: '/salary-management', label: 'Salary Management', icon: Wallet },
  { to: '/advance-management', label: 'Advance Management', icon: HandCoins },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ROUTE_TITLES = {
  '/': 'Dashboard',
  '/labourers': 'Labour Management',
  '/lands': 'Land Management',
  '/reports': 'Reports',
  '/attendance': 'Daily Attendance',
  '/work-management': 'Work Management',
  '/weekly-reports': 'Weekly Reports',
  '/salary-management': 'Salary Management',
  '/advance-management': 'Advance Management',
  '/settings': 'Settings',
};

export default function Layout() {
  const { user, profile, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const currentTitle = location.pathname.startsWith('/labourers/')
    ? 'Individual Labour Report'
    : ROUTE_TITLES[location.pathname] || 'Cardamom Labour Management';

  const displayName =
    profile?.full_name || user?.user_metadata?.full_name || user?.email || 'Estate Admin';
  const plantationName =
    profile?.plantation_name || 'Cardamom Plantation Estate';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <Sprout size={22} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="brand-title">Cardamom Estate</div>
            <div className="brand-subtitle" title={plantationName}>
              {plantationName}
            </div>
          </div>
          {sidebarOpen && (
            <button
              type="button"
              className="btn-ghost"
              style={{ color: '#fff', border: 'none', cursor: 'pointer', padding: 4 }}
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="user-avatar">{initials || 'CA'}</div>
            <div className="user-meta">
              <div className="user-name">{displayName}</div>
              <div className="user-role">{profile?.role || 'admin'}</div>
            </div>
          </div>
          <button type="button" className="sidebar-signout" onClick={signOut}>
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="main-wrapper">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <h1 className="page-heading">{currentTitle}</h1>
          </div>
          <div className="topbar-right">
            <div className="date-chip">
              <Calendar size={14} />
              <span>Today: {formatDisplayDate(toISODate())}</span>
            </div>
          </div>
        </header>

        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
