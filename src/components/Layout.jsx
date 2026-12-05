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
  UserCog,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { t as translateUI } from '../utils/i18n';
import { formatDisplayDate, toISODate } from '../utils/dateUtils';
import { canAccess } from '../utils/permissions';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, module: 'dashboard' },
  { to: '/labourers', label: 'Labour Management', icon: Users, module: 'labourers' },
  { to: '/lands', label: 'Land Management', icon: MapPinned, module: 'lands' },
  { to: '/reports', label: 'Reports', icon: FileText, module: 'reports' },
  { to: '/attendance', label: 'Daily Attendance', icon: CalendarCheck, module: 'attendance' },
  { to: '/work-management', label: 'Work Management', icon: Briefcase, module: 'work_management' },
  { to: '/weekly-reports', label: 'Weekly Reports', icon: FileSpreadsheet, module: 'reports' },
  { to: '/salary-management', label: 'Salary Management', icon: Wallet, module: 'payments' },
  { to: '/advance-management', label: 'Advance Management', icon: HandCoins, module: 'advances' },
  { to: '/team', label: 'Team Management', icon: UserCog, ownerOnly: true },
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
  '/team': 'Team Management',
};

export default function Layout() {
  const { user, profile, signOut } = useAuth();
  const { language, setLanguage } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const currentTitle = location.pathname.startsWith('/labourers/')
    ? 'Individual Labour Report'
    : ROUTE_TITLES[location.pathname] || 'Cardamom Labour Management';

  const displayName =
    profile?.full_name || user?.user_metadata?.full_name || user?.email || 'Estate Admin';
  const plantationName =
    profile?.estate_name || profile?.plantation_name || 'Cardamom Plantation Estate';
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
            <div className="brand-title">{translateUI("Cardamom Estate")}</div>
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
              aria-label={translateUI("Close navigation")}
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label={translateUI("Main navigation")}>
          {NAV_ITEMS.filter((item) => (
            item.ownerOnly
              ? ['owner', 'admin'].includes(profile?.role)
              : canAccess(profile, item.module)
          )).map((item) => {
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
                <span>{translateUI(item.label)}</span>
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
            <span>{translateUI("Sign Out")}</span>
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
              aria-label={translateUI("Open navigation menu")}
            >
              <Menu size={20} />
            </button>
            <h1 className="page-heading">{translateUI(currentTitle)}</h1>
          </div>
          <div className="topbar-right">
            <label className="language-select-wrap">
              <span className="sr-only">{translateUI("Language")}</span>
              <select
                className="language-select"
                aria-label={translateUI("Select language")}
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
              >
                <option value="en">{translateUI("English 🇬🇧")}</option>
                <option value="ta">{translateUI("தமிழ் 🇮🇳")}</option>
              </select>
            </label>
            <div className="date-chip">
              <Calendar size={14} />
              <span>{translateUI('Today:')} {formatDisplayDate(toISODate())}</span>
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
