import {
  LayoutDashboard,
  Server,
  Globe2,
  Layers,
  Megaphone,
  ArrowLeftRight,
  BarChart3,
  Activity,
  ScrollText,
  Settings,
  KeyRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  keywords?: string[];
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const SIDEBAR_NAV: NavSection[] = [
  {
    title: "OVERVIEW",
    items: [
      {
        label: "Dashboard",
        href: "/",
        icon: LayoutDashboard,
        keywords: ["overview", "home", "summary"],
      },
    ],
  },
  {
    title: "MANAGEMENT",
    items: [
      {
        label: "Providers",
        href: "/providers",
        icon: Server,
        keywords: ["api", "balance", "connections", "vendors"],
      },
      {
        label: "Audiences",
        href: "/audiences",
        icon: Globe2,
        keywords: ["sri lanka", "foreign", "lk", "countries", "targeting"],
      },
      {
        label: "Services",
        href: "/services",
        icon: Layers,
        keywords: ["catalogue", "pricing", "compare", "quotes"],
      },
      {
        label: "Campaigns",
        href: "/campaigns",
        icon: Megaphone,
        keywords: ["ads", "budgets", "schedule"],
      },
      {
        label: "Transactions",
        href: "/transactions",
        icon: ArrowLeftRight,
        keywords: ["finance", "top-up", "spending", "csv", "ledger"],
      },
    ],
  },
  {
    title: "ANALYTICS",
    items: [
      {
        label: "Spending Analytics",
        href: "/spending-analytics",
        icon: BarChart3,
        keywords: ["charts", "daily", "weekly", "monthly", "expenses"],
      },
      {
        label: "Provider Performance",
        href: "/provider-performance",
        icon: Activity,
        keywords: ["health", "uptime", "sync", "reliability"],
      },
      {
        label: "Activity Logs",
        href: "/activity-logs",
        icon: ScrollText,
        keywords: ["audit", "events", "history"],
      },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      {
        label: "Settings",
        href: "/settings",
        icon: Settings,
        keywords: ["workspace", "preferences", "security"],
      },
      {
        label: "API Configuration",
        href: "/api-configuration",
        icon: KeyRound,
        keywords: ["keys", "credentials", "adapters", "secrets"],
      },
    ],
  },
];

export const ALL_NAV_ITEMS = SIDEBAR_NAV.flatMap((s) => s.items);

export function getRouteBreadcrumb(pathname: string): { label: string; section: string } {
  if (pathname.startsWith("/campaigns/") && pathname !== "/campaigns") {
    return { label: "Campaign Details", section: "Management" };
  }
  for (const section of SIDEBAR_NAV) {
    for (const item of section.items) {
      if (item.href === pathname) {
        return {
          label: item.label,
          section:
            section.title.charAt(0) + section.title.slice(1).toLowerCase(),
        };
      }
    }
  }
  return { label: "Dashboard", section: "Overview" };
}
