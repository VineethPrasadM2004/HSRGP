import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import type { UserRole } from "@/lib/api";

const ROLE_DASHBOARD: Record<UserRole, string> = {
  admin: "/admin/dashboard",
  hr: "/hr/dashboard",
  finance: "/finance/dashboard",
  sde: "/sde/dashboard",
};

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** If set, redirect to role dashboard when user has no token (instead of /login) */
  allowGuest?: boolean;
}

export default function ProtectedRoute({ children, allowGuest }: ProtectedRouteProps) {
  const { token, user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (!token) {
    if (allowGuest) return <>{children}</>;
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

/** Redirects to role-specific dashboard when user is logged in; to /login otherwise */
export function AppIndexRedirect() {
  const { token, user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  const dashboard = ROLE_DASHBOARD[user.role];
  return <Navigate to={dashboard} replace />;
}
