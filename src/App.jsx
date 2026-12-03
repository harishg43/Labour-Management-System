import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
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

function AppRoutes() {
  const { isConfigured, loading, session } = useAuth();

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

  if (!session) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/labourers" element={<LabourManagementPage />} />
        <Route path="/labourers/:id" element={<IndividualLabourReportPage />} />
        <Route path="/lands" element={<LandManagementPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/attendance" element={<DailyAttendancePage />} />
        <Route path="/work-management" element={<WorkManagementPage />} />
        <Route path="/weekly-reports" element={<ReportsPage defaultReport="weekly" />} />
        <Route path="/salary-management" element={<SalaryManagementPage />} />
        <Route path="/advance-management" element={<AdvanceManagementPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
