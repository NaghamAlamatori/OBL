import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import { PageLoader } from "@/components/ui/PageLoader";
import { LoginPage } from "@/pages/LoginPage";
import { CalendarPage } from "@/pages/CalendarPage";
import { NewAppointmentPage } from "@/pages/NewAppointmentPage";
import { AppointmentDetailsPage } from "@/pages/AppointmentDetailsPage";
import { EditAppointmentPage } from "@/pages/EditAppointmentPage";
import { NewOffDayPage } from "@/pages/NewOffDayPage";
import { EditOffDayPage } from "@/pages/EditOffDayPage";
import { ClientsPage } from "@/pages/ClientsPage";
import { ClientProfilePage } from "@/pages/ClientProfilePage";
import { StaffPage } from "@/pages/StaffPage";
import { StaffProfilePage } from "@/pages/StaffProfilePage";
import { ServicesPage } from "@/pages/ServicesPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { UsersPage } from "@/pages/UsersPage";

function AdminOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== "admin") {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function AuthenticatedApp() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--background)] p-4">
        <div className="w-full max-w-md">
          <PageLoader message="جاري التحقق من الجلسة..." />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<CalendarPage />} />
        <Route path="/appointments/new" element={<NewAppointmentPage />} />
        <Route path="/appointments/:id" element={<AppointmentDetailsPage />} />
        <Route
          path="/appointments/:id/edit"
          element={
            <AdminOnly>
              <EditAppointmentPage />
            </AdminOnly>
          }
        />
        <Route
          path="/off-days/new"
          element={
            <AdminOnly>
              <NewOffDayPage />
            </AdminOnly>
          }
        />
        <Route
          path="/off-days/:id/edit"
          element={
            <AdminOnly>
              <EditOffDayPage />
            </AdminOnly>
          }
        />
        <Route path="/clients" element={<ClientsPage />} />
        <Route path="/clients/:id" element={<ClientProfilePage />} />
        <Route
          path="/staff"
          element={
            <AdminOnly>
              <StaffPage />
            </AdminOnly>
          }
        />
        <Route
          path="/staff/:id"
          element={
            <AdminOnly>
              <StaffProfilePage />
            </AdminOnly>
          }
        />
        <Route
          path="/services"
          element={
            <AdminOnly>
              <ServicesPage />
            </AdminOnly>
          }
        />
        <Route
          path="/reports"
          element={
            <AdminOnly>
              <ReportsPage />
            </AdminOnly>
          }
        />
        <Route
          path="/users"
          element={
            <AdminOnly>
              <UsersPage />
            </AdminOnly>
          }
        />
        <Route
          path="/settings"
          element={
            <AdminOnly>
              <SettingsPage />
            </AdminOnly>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthenticatedApp />
    </AuthProvider>
  );
}
