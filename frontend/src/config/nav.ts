import type React from "react";
import type { UserRole } from "@/lib/api";
import {
  LayoutDashboard,
  Receipt,
  Wallet,
  BarChart3,
  Users,
  UsersRound,
  FileText,
  AlertCircle,
  Bell,
  UserCircle,
  ClipboardList,
} from "lucide-react";

export interface NavItem {
  label: string;
  path: string;
  // lucide-react icons accept `size?: string | number`, so keep this compatible
  icon: React.ComponentType<{ size?: string | number; className?: string }>;
}

export const ROLE_NAV: Record<UserRole, NavItem[]> = {
  admin: [
    { label: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard },
    { label: "Users", path: "/admin/users", icon: Users },
    { label: "Teams", path: "/admin/teams", icon: UsersRound },
    { label: "Reports", path: "/admin/reports", icon: FileText },
    { label: "Report History", path: "/admin/reports/history", icon: BarChart3 },
    { label: "Failed Jobs", path: "/admin/failed-jobs", icon: AlertCircle },
    { label: "Notifications", path: "/admin/notifications", icon: Bell },
    { label: "Profile", path: "/admin/profile", icon: UserCircle },
  ],
  hr: [
    { label: "Dashboard", path: "/hr/dashboard", icon: LayoutDashboard },
    { label: "Employees", path: "/hr/employees", icon: Users },
    { label: "Team Reports", path: "/hr/team-reports", icon: FileText },
    { label: "Leave Requests", path: "/hr/leaves", icon: ClipboardList },
    { label: "Profile", path: "/hr/profile", icon: UserCircle },
  ],
  finance: [
    { label: "Dashboard", path: "/finance/dashboard", icon: LayoutDashboard },
    { label: "Payroll Reports", path: "/finance/payroll", icon: Receipt },
    { label: "Generate Report", path: "/finance/generate", icon: FileText },
    { label: "Reports History", path: "/finance/reports", icon: BarChart3 },
    { label: "Profile", path: "/finance/profile", icon: UserCircle },
  ],
  sde: [
    { label: "Dashboard", path: "/sde/dashboard", icon: LayoutDashboard },
    { label: "Metrics", path: "/sde/metrics", icon: BarChart3 },
    { label: "Reports", path: "/sde/reports", icon: FileText },
    { label: "Report History", path: "/sde/reports/history", icon: BarChart3 },
    { label: "Notifications", path: "/sde/notifications", icon: Bell },
    { label: "Profile", path: "/sde/profile", icon: UserCircle },
  ],
};
