"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Calendar,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { ActivityLogRecord } from "@/types/database";
import { ALL_NAV_ITEMS, getRouteBreadcrumb, SIDEBAR_NAV } from "./nav-config";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { signOutAction } from "@/actions/auth";

interface AppShellProps {
  children: React.ReactNode;
  userEmail: string | null;
  supabaseConfigured: boolean;
  recentNotifications?: ActivityLogRecord[];
}

export function AppShell({
  children,
  userEmail,
  supabaseConfigured,
  recentNotifications = [],
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  const breadcrumb = getRouteBreadcrumb(pathname);
  const todayLabel = React.useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date()),
    []
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredNav = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ALL_NAV_ITEMS;
    return ALL_NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords?.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  const ownerInitial = (userEmail?.[0] ?? "O").toUpperCase();

  const renderSidebarContent = (isMobile = false) => {
    const isCompact = collapsed && !isMobile;

    return (
      <div className="flex h-full flex-col bg-[#0B1120] text-[#CBD5E1]">
        {/* Brand Header */}
        <div
          className={cn(
            "flex h-14 items-center border-b border-[#1E293B] px-3.5",
            isCompact ? "justify-center" : "justify-between"
          )}
        >
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#635BFF] text-white shadow-sm">
              <span className="text-xs font-bold tracking-tight">N</span>
            </div>
            {!isCompact ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-[0.14em] text-white">
                  NEXORA
                </p>
                <p className="truncate text-[10px] text-[#64748B]">
                  Campaign Ops
                </p>
              </div>
            ) : null}
          </Link>

          {isMobile ? (
            <button
              onClick={() => setMobileOpen(false)}
              className="rounded-[8px] p-1.5 text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : !isCompact ? (
            <button
              onClick={() => setCollapsed(true)}
              className="rounded-[7px] p-1.5 text-[#64748B] transition-colors hover:bg-[#1E293B] hover:text-white cursor-pointer"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {SIDEBAR_NAV.map((section) => (
            <div key={section.title}>
              {!isCompact ? (
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  {section.title}
                </p>
              ) : (
                <div className="mx-auto mb-2 h-px w-6 bg-[#1E293B]" />
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href);

                  const linkNode = (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-[13px] font-medium transition-colors",
                        isCompact && "justify-center px-0",
                        isActive
                          ? "bg-[#1E293B] text-white"
                          : "text-[#94A3B8] hover:bg-[#111827] hover:text-[#F1F5F9]"
                      )}
                    >
                      {isActive ? (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#635BFF]" />
                      ) : null}
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isActive
                            ? "text-[#818CF8]"
                            : "text-[#64748B] group-hover:text-[#CBD5E1]"
                        )}
                      />
                      {!isCompact ? (
                        <span className="truncate">{item.label}</span>
                      ) : null}
                    </Link>
                  );

                  if (isCompact) {
                    return (
                      <Tooltip key={item.href}>
                        <TooltipTrigger asChild>{linkNode}</TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    );
                  }

                  return linkNode;
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Expand button when collapsed */}
        {isCompact ? (
          <div className="flex justify-center border-t border-[#1E293B] py-2.5">
            <button
              onClick={() => setCollapsed(false)}
              className="rounded-[7px] p-1.5 text-[#64748B] hover:bg-[#1E293B] hover:text-white cursor-pointer"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* User Profile Footer */}
        <div className="border-t border-[#1E293B] p-3">
          <div
            className={cn(
              "flex items-center gap-2.5 rounded-[9px] bg-[#111827]/80 p-2",
              isCompact && "justify-center p-1.5"
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1E293B] text-xs font-semibold text-white ring-1 ring-[#334155]">
              {ownerInitial}
            </div>
            {!isCompact ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-white">
                  Workspace Owner
                </p>
                <p className="truncate text-[11px] text-[#64748B]">
                  {userEmail ?? "Setup Mode"}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col border-r border-[#1E293B] transition-all duration-200",
          collapsed ? "lg:w-[68px]" : "lg:w-[244px]"
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex w-[260px] flex-col">
            {renderSidebarContent(true)}
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-all duration-200",
          collapsed ? "lg:pl-[68px]" : "lg:pl-[244px]"
        )}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="hidden sm:inline text-[#64748B]">
                {breadcrumb.section}
              </span>
              <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-[#94A3B8]" />
              <span className="truncate font-semibold text-[#111827]">
                {breadcrumb.label}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Global Search Trigger */}
            <button
              onClick={() => setSearchOpen(true)}
              className="flex h-8 items-center gap-2 rounded-[9px] border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#64748B] transition-colors hover:border-[#CBD5E1] hover:bg-white cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Quick jump...</span>
              <kbd className="hidden md:inline-flex items-center rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                ⌘K
              </kbd>
            </button>

            {/* Current Date */}
            <div className="hidden xl:flex items-center gap-1.5 rounded-[9px] border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#64748B]">
              <Calendar className="h-3.5 w-3.5" />
              <span>{todayLabel}</span>
            </div>

            {/* Notifications Popover */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="relative flex h-8 w-8 items-center justify-center rounded-[9px] border border-[#E5E7EB] bg-white text-[#64748B] transition-colors hover:bg-[#F8FAFC] hover:text-[#111827] cursor-pointer"
                  aria-label="Activity notifications"
                >
                  <Bell className="h-4 w-4" />
                  {recentNotifications.length > 0 ? (
                    <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#635BFF]" />
                  ) : null}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel className="flex items-center justify-between">
                  <span>Recent Activity</span>
                  <span className="text-[10px] font-normal text-[#64748B]">
                    Latest {recentNotifications.length}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {recentNotifications.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[#64748B]">
                    No recent workspace notifications.
                  </div>
                ) : (
                  recentNotifications.map((item) => (
                    <DropdownMenuItem
                      key={item.id}
                      onClick={() => router.push("/activity-logs")}
                      className="flex flex-col items-start gap-0.5 py-2"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#635BFF]">
                          {item.entity_type}
                        </span>
                        <span className="text-[10px] text-[#94A3B8]">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs text-[#111827]">
                        {item.message}
                      </p>
                    </DropdownMenuItem>
                  ))
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => router.push("/activity-logs")}
                  className="justify-center text-xs font-medium text-[#635BFF]"
                >
                  View all audit logs
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Profile Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex h-8 items-center gap-2 rounded-[9px] border border-[#E5E7EB] bg-white px-2 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] cursor-pointer">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#635BFF]/10 text-[11px] font-semibold text-[#635BFF]">
                    {ownerInitial}
                  </span>
                  <span className="hidden sm:inline max-w-[120px] truncate">
                    {userEmail ?? "Owner"}
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  {userEmail ?? "Private Owner"}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/settings")}>
                  <Settings className="h-3.5 w-3.5 text-[#64748B]" />
                  Workspace Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/api-configuration")}>
                  <User className="h-3.5 w-3.5 text-[#64748B]" />
                  API Configuration
                </DropdownMenuItem>
                {supabaseConfigured ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-[#EF4444] focus:text-[#EF4444]"
                      onClick={() => signOutAction()}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Supabase Configuration Banner when env vars are not yet set */}
        {!supabaseConfigured ? (
          <div className="border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 sm:px-6">
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 text-xs text-[#92400E]">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
                <span>
                  <strong>Supabase not configured:</strong> Add{" "}
                  <code className="rounded bg-[#FEF3C7] px-1 py-0.5 font-mono text-[11px]">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="rounded bg-[#FEF3C7] px-1 py-0.5 font-mono text-[11px]">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{" "}
                  in <code className="font-mono">.env.local</code> and apply the SQL migration to persist live data.
                </span>
              </div>
              <Link
                href="/settings"
                className="font-semibold text-[#B45309] underline underline-offset-2 hover:text-[#78350F]"
              >
                View setup checklist
              </Link>
            </div>
          </div>
        ) : null}

        {/* Page Container */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>

      {/* Global Quick-Jump Dialog */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-md p-4">
          <DialogHeader>
            <DialogTitle className="text-sm">Quick Navigation</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Search pages (e.g., providers, audiences, csv, logs)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
          <div className="max-h-64 overflow-y-auto space-y-1">
            {filteredNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.href}
                  onClick={() => {
                    router.push(item.href);
                    setSearchOpen(false);
                    setSearchQuery("");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <Icon className="h-4 w-4 text-[#64748B]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            {filteredNav.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#64748B]">
                No matching destinations.
              </p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
