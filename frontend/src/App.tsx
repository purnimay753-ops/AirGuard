import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Spinner } from './components/ui';
import { AppProvider } from './context/AppContext';
import { useAuth } from './context/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { AirQualityPage } from './pages/AirQualityPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { HealthRiskPage } from './pages/HealthRiskPage';
import { HistoryPage } from './pages/HistoryPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';

/** Only logged-in users get past this point; others are sent to /login and returned afterwards. */
function RequireAuth() {
  const { user, initialising } = useAuth();
  const location = useLocation();
  if (initialising) return <Spinner label="Restoring your session" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <AppProvider>
      <Outlet />
    </AppProvider>
  );
}

function NotFound() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-fg-muted">The page you are looking for does not exist.</p>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="air-quality" element={<AirQualityPage />} />
          <Route path="health-risk" element={<HealthRiskPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="alerts" element={<AlertsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
