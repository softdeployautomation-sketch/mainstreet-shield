import {
  LayoutDashboard,
  Boxes,
  ShieldAlert,
  FileText,
  MonitorPlay,
  Settings,
  CheckCircle2,
  ShieldCheck,
  Bot,
  Plug,
  UserCircle,
  Clock,
  Bell,
} from "lucide-react";

export const MONITORING_ITEMS: NavItem[] = [
  {
    href: "/dashboard/monitoring",
    label: "Monitoring overview",
    icon: MonitorPlay,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/monitoring/assets",
    label: "Monitored assets",
    icon: Boxes,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/monitoring/endpoints",
    label: "Endpoint status",
    icon: MonitorPlay,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/monitoring/alerts",
    label: "Alerts and activity",
    icon: ShieldAlert,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/monitoring/config",
    label: "Monitoring configuration",
    icon: FileText,
    disabled: true,
    badge: "Not connected",
    minTier: "5",
  },
];

export interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  disabled?: boolean;
  badge?: "Soon" | string;
  minTier?: "3" | "5";
}

export const DEFENCE_ITEMS: NavItem[] = [
  {
    href: "/dashboard/defence",
    label: "Defence overview",
    icon: ShieldCheck,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/defence/protection",
    label: "Protection status",
    icon: ShieldAlert,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/defence/recommendations",
    label: "Security recommendations",
    icon: FileText,
    disabled: true,
    badge: "Coming soon",
    minTier: "5",
  },
  {
    href: "/dashboard/defence/response",
    label: "Response and remediation",
    icon: Clock,
    disabled: true,
    badge: "Not connected",
    minTier: "5",
  },
];

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/assets", label: "Assets", icon: Boxes },
  {
    href: "/dashboard/assessments",
    label: "Assessments",
    icon: ShieldCheck,
  },
  {
    href: "/dashboard/findings",
    label: "Findings",
    icon: ShieldAlert,
  },
  {
    href: "/dashboard/evidence",
    label: "Evidence",
    icon: FileText,
  },
  {
    href: "/dashboard/agent",
    label: "AI Agent",
    icon: Bot,
    minTier: "3",
  },
  {
    href: "/dashboard/notifications",
    label: "Notifications",
    icon: Bell,
    minTier: "3",
  },
  { href: "/dashboard/workflows", label: "Workflows", icon: CheckCircle2 },
  { href: "/dashboard/reports", label: "Reports", icon: FileText },
  {
    href: "/shield",
    label: "Lab Console",
    icon: MonitorPlay,
    minTier: "5",
  },
  {
    href: "/dashboard/integrations",
    label: "Integrations",
    icon: Plug,
  },
  {
    href: "/dashboard/admin",
    label: "Administration",
    icon: UserCircle,
  },
  { href: "/settings", label: "Settings", icon: Settings },
  ...MONITORING_ITEMS,
  ...DEFENCE_ITEMS,
];

export const NAV_GROUPS = [
  {
    label: "Core",
    items: NAV_ITEMS.filter(
      (i) =>
        i.label === "Overview" ||
        i.label === "Assets" ||
        i.label === "Assessments" ||
        i.label === "Findings" ||
        i.label === "Evidence" ||
        i.label === "AI Agent",
    ),
  },
  {
    label: "Operations",
    items: NAV_ITEMS.filter(
      (i) =>
        i.label === "Workflows" ||
        i.label === "Reports" ||
        i.label === "Lab Console",
    ),
  },
  {
    label: "Platform",
    items: NAV_ITEMS.filter(
      (i) =>
        i.label === "Integrations" ||
        i.label === "Administration" ||
        i.label === "Settings",
    ),
  },
  {
    label: "Monitoring",
    items: NAV_ITEMS.filter((i) => i.href.startsWith("/dashboard/monitoring")),
  },
  {
    label: "Defence",
    items: NAV_ITEMS.filter((i) => i.href.startsWith("/dashboard/defence")),
  },
] as const;
