import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute, { AppIndexRedirect } from "@/components/ProtectedRoute";
import LoginPage from "@/pages/LoginPage";
import AdminDashboardPage from "@/pages/admin/DashboardPage";
import AdminProfilePage from "@/pages/admin/ProfilePage";
import AdminUsersPage from "@/pages/admin/UsersPage";
import AdminUserDetailPage from "@/pages/admin/UserDetailPage";
import AdminTeamsPage from "@/pages/admin/TeamsPage";
import AdminReportsPage from "@/pages/admin/ReportsPage";
import AdminReportsHistoryPage from "@/pages/admin/ReportsHistoryPage";
import AdminFailedJobsPage from "@/pages/admin/FailedJobsPage";
import AdminNotificationsPage from "@/pages/admin/NotificationsPage";
import HrDashboardPage from "@/pages/hr/DashboardPage";
import FinanceDashboardPage from "@/pages/finance/DashboardPage";
import SdeDashboardPage from "@/pages/sde/DashboardPage";
import SdeProfilePage from "@/pages/sde/SdeProfilePage";
import SdeReportsPage from "@/pages/sde/SdeReportsPage";
import SdeReportsHistoryPage from "@/pages/sde/SdeReportsHistoryPage";
import SdeMetricsPage from "@/pages/sde/SdeMetricsPage";
import SdeNotificationsPage from "@/pages/sde/NotificationsPage";
import DashboardLayout from "@/components/DashboardLayout";
import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<AppIndexRedirect />} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="dashboard" element={<AdminDashboardPage />} />
              <Route path="profile" element={<AdminProfilePage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="users/:id" element={<AdminUserDetailPage />} />
              <Route path="teams" element={<AdminTeamsPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="reports/history" element={<AdminReportsHistoryPage />} />
              <Route path="failed-jobs" element={<AdminFailedJobsPage />} />
              <Route path="notifications" element={<AdminNotificationsPage />} />
              <Route path="*" element={<AdminDashboardPage />} />
            </Route>
            <Route
              path="/hr"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<HrDashboardPage />} />
              <Route path="dashboard" element={<HrDashboardPage />} />
              <Route path="*" element={<HrDashboardPage />} />
            </Route>
            <Route
              path="/finance"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<FinanceDashboardPage />} />
              <Route path="dashboard" element={<FinanceDashboardPage />} />
              <Route path="*" element={<FinanceDashboardPage />} />
            </Route>
            <Route
              path="/sde"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/sde/dashboard" replace />} />
              <Route path="dashboard" element={<SdeDashboardPage />} />
              <Route path="metrics" element={<SdeMetricsPage />} />
              <Route path="profile" element={<SdeProfilePage />} />
              <Route path="reports" element={<SdeReportsPage />} />
              <Route path="reports/history" element={<SdeReportsHistoryPage />} />
              <Route path="notifications" element={<SdeNotificationsPage />} />
              <Route path="*" element={<Navigate to="/sde/dashboard" replace />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
