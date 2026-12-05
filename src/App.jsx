import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { LanguageProvider, useLanguage } from './contexts/LanguageContext';
import Layout from './components/Layout';
import LoadingSpinner from './components/LoadingSpinner';
import SetupNoticePage from './pages/SetupNoticePage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import LabourManagementPage from './pages/LabourManagementPage';
import IndividualLabourReportPage from './pages/IndividualLabourReportPage';
import DailyAttendancePage from './pages/ManualAttendancePage';
import LandManagementPage from './pages/LandManagementPage';
import ReportsPage from './pages/ReportsPage';
import WorkManagementPage from './pages/WorkManagementPage';
import SalaryManagementPage from './pages/SalaryManagementPage';
import AdvanceManagementPage from './pages/AdvanceManagementPage';
import SettingsPage from './pages/SettingsPage';
import PasswordResetPage from './pages/PasswordResetPage';
import TeamManagementPage from './pages/TeamManagementPage';
import { canAccess } from './utils/permissions';
import { t as translateUI } from './utils/i18n';

function ModuleRoute({ moduleName, children, ownerOnly = false }) {
  const { profile } = useAuth();
  const allowed = ownerOnly
    ? ['owner', 'admin'].includes(profile?.role)
    : canAccess(profile, moduleName);
  if (!allowed) {
    return (
      <div className="card">
        <div className="card-body">
          <h2>{translateUI('Access denied')}</h2>
          <p>{translateUI('Your account does not have permission to view this page.')}</p>
        </div>
      </div>
    );
  }
  return children;
}

function AppRoutes() {
  const { isConfigured, loading, session, profile, profileError, profileLoading, signOut } = useAuth();
  const location = useLocation();
  useLanguage();

  if (!isConfigured) {
    return <SetupNoticePage />;
  }

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingSpinner label="Connecting to Cardamom Estate..." />
      </div>
    );
  }

  if (location.pathname === '/reset-password') {
    return <PasswordResetPage />;
  }

  if (!session) {
    return <LoginPage />;
  }

  if (profileLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingSpinner label="Loading account..." />
      </div>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="alert alert-danger">
            {profileError?.message || 'This account has no active estate profile. Contact the platform administrator.'}
          </div>
          <button type="button" className="btn btn-primary auth-submit" onClick={() => signOut()}>
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (profile.is_active === false || (profile.role !== 'admin' && !profile.owner_id)) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="alert alert-danger">This account is inactive or has no active estate assignment.</div>
          <button type="button" className="btn btn-primary auth-submit" onClick={() => signOut()}>
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<ModuleRoute moduleName="dashboard"><DashboardPage /></ModuleRoute>} />
        <Route path="/labourers" element={<ModuleRoute moduleName="labourers"><LabourManagementPage /></ModuleRoute>} />
        <Route path="/labourers/:id" element={<ModuleRoute moduleName="labourers"><IndividualLabourReportPage /></ModuleRoute>} />
        <Route path="/lands" element={<ModuleRoute moduleName="lands"><LandManagementPage /></ModuleRoute>} />
        <Route path="/reports" element={<ModuleRoute moduleName="reports"><ReportsPage /></ModuleRoute>} />
        <Route path="/attendance" element={<ModuleRoute moduleName="attendance"><DailyAttendancePage /></ModuleRoute>} />
        <Route path="/work-management" element={<ModuleRoute moduleName="work_management"><WorkManagementPage /></ModuleRoute>} />
        <Route path="/weekly-reports" element={<ModuleRoute moduleName="reports"><ReportsPage defaultReport="weekly" /></ModuleRoute>} />
        <Route path="/salary-management" element={<ModuleRoute moduleName="payments"><SalaryManagementPage /></ModuleRoute>} />
        <Route path="/advance-management" element={<ModuleRoute moduleName="advances"><AdvanceManagementPage /></ModuleRoute>} />
        <Route path="/team" element={<ModuleRoute ownerOnly><TeamManagementPage /></ModuleRoute>} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
