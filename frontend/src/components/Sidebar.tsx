import { NavLink, useNavigate } from "react-router-dom";
import { LogOut, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_NAV } from "@/config/nav";
import { avatarUrlForDisplay, type UserRole } from "@/lib/api";
import { cn } from "@/lib/utils";

interface SidebarProps {
  role: UserRole;
  /** On mobile: sidebar is overlay; pass true when open */
  mobileOpen?: boolean;
  /** On mobile: call when a link is clicked or overlay should close */
  onMobileClose?: () => void;
}

export default function Sidebar({ role, mobileOpen = false, onMobileClose }: SidebarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const navItems = ROLE_NAV[role] ?? [];

  function handleLogout() {
    logout();
    navigate("/login");
  }

  const content = (
    <>
      {/* Mobile: close button — min 44px touch target, safe area */}
      {onMobileClose && (
        <div className="flex justify-end p-2 md:hidden pt-[max(0.5rem,env(safe-area-inset-top))]">
          <Button
            variant="ghost"
            size="icon"
            onClick={onMobileClose}
            className="text-sidebar-dark-fg min-h-11 min-w-11 touch-manipulation"
            aria-label="Close menu"
          >
            <X size={20} />
          </Button>
        </div>
      )}
      {/* Profile — centered avatar and name */}
      <div className="mb-6 md:mb-10 flex flex-col items-center text-center px-2 pt-2 md:pt-0">
        <Avatar className="mb-3 h-14 w-14 md:h-16 md:w-16 border-2 border-sidebar-dark-active/20 shrink-0">
          {user?.avatarUrl ? (
            <AvatarImage src={avatarUrlForDisplay(user.avatarUrl) ?? user.avatarUrl} alt="" className="object-cover" />
          ) : null}
          <AvatarFallback className="text-xl md:text-2xl font-semibold text-muted-foreground bg-muted">
            {user?.email?.[0]?.toUpperCase() ?? "?"}
          </AvatarFallback>
        </Avatar>
        <h2 className="text-sidebar-dark-heading font-bold text-base md:text-lg truncate w-full">
          {user?.display_name ?? user?.email?.split("@")[0] ?? "User"}
        </h2>
      </div>

      {/* Nav — min 44px touch targets on mobile */}
      <nav className="flex flex-col gap-0.5 flex-1 min-h-0 py-2 md:py-0">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={onMobileClose}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg text-sm font-medium transition-colors min-h-11 md:min-h-0 md:py-2.5 px-3 py-3 md:py-2.5 touch-manipulation active:scale-[0.98]",
                  isActive
                    ? "text-sidebar-dark-active bg-sidebar-dark-active/10"
                    : "text-sidebar-dark-fg hover:text-sidebar-dark-heading hover:bg-sidebar-dark-active/5"
                )
              }
            >
              <Icon size={20} className="shrink-0 md:w-[18px] md:h-[18px]" aria-hidden />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:pb-0 shrink-0">
        <Button
          variant="ghost"
          className="w-full justify-start gap-3 text-sidebar-dark-fg hover:text-sidebar-dark-heading hover:bg-sidebar-dark-active/10 min-h-11 md:min-h-0 py-3 md:py-2 touch-manipulation"
          onClick={handleLogout}
        >
          <LogOut size={20} className="shrink-0 md:w-[18px] md:h-[18px]" aria-hidden />
          Logout
        </Button>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile overlay backdrop */}
      {onMobileClose && (
        <div
          className={cn(
            "fixed inset-0 z-40 bg-black/50 transition-opacity md:hidden",
            mobileOpen ? "opacity-100" : "opacity-0 pointer-events-none"
          )}
          onClick={onMobileClose}
          aria-hidden
        />
      )}
      <aside
        className={cn(
          "bg-sidebar-dark-bg flex flex-col min-h-screen min-h-[100dvh] shrink-0 p-4 md:p-6 overflow-x-hidden",
          "w-60 pl-[max(1rem,env(safe-area-inset-left))]",
          onMobileClose &&
            "fixed inset-y-0 left-0 z-50 w-[min(20rem,calc(100vw-2rem))] max-w-[85vw] transform transition-transform duration-200 ease-out md:static md:transform-none md:w-60 md:pl-6 md:max-w-none",
          onMobileClose && !mobileOpen && "-translate-x-full md:translate-x-0"
        )}
        aria-label="Main navigation"
      >
        {content}
      </aside>
    </>
  );
}
