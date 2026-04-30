import { useState } from "react";
import { Outlet } from "react-router-dom";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import Sidebar from "@/components/Sidebar";
import { useAuth } from "@/contexts/AuthContext";
import type { UserRole } from "@/lib/api";
import { NotificationsRealtimeProvider } from "@/contexts/NotificationsRealtimeContext";

export default function DashboardLayout() {
  const { user } = useAuth();
  const role = (user?.role ?? "sde") as UserRole;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <NotificationsRealtimeProvider>
      <div className="flex min-h-screen bg-background">
        <Sidebar
          role={role}
          mobileOpen={sidebarOpen}
          onMobileClose={() => setSidebarOpen(false)}
        />
        <div className="flex flex-1 flex-col min-w-0">
          {/* Mobile: top bar with menu button — safe area for notched devices */}
          <header className="sticky top-0 z-30 flex items-center gap-2 border-b bg-background pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:hidden min-h-11">
            <Button
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11 touch-manipulation shrink-0"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={24} />
            </Button>
            <span className="font-semibold truncate">
              {user?.display_name ?? user?.email?.split("@")[0] ?? "Dashboard"}
            </span>
          </header>
          <main className="flex-1 p-4 md:p-8 overflow-hidden min-h-0 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Outlet />
          </main>
        </div>
      </div>
    </NotificationsRealtimeProvider>
  );
}
