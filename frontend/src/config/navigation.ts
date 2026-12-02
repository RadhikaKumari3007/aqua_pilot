import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Bell,
  BellRing,
  Building2,
  ClipboardList,
  LayoutDashboard,
  Network,
  Users,
  Wrench,
} from "lucide-react";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  eyebrow: string;
  description: string;
  badgeCountKey?: "activeIncidents" | "openAlerts" | "openRepairs";
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const AUTHORITY_NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    to: "/",
    icon: LayoutDashboard,
    eyebrow: "Authority",
    description:
      "Plain-language summary of active water network incidents, work orders, and simulated health.",
  },
  {
    label: "Network",
    to: "/network",
    icon: Network,
    eyebrow: "Authority",
    description:
      "Geographical water network map, hydraulic failure simulation, and response comparison.",
  },
  {
    label: "Incidents",
    to: "/incidents",
    icon: AlertTriangle,
    eyebrow: "Authority",
    description:
      "Track active network incidents from detection through field investigation and closure.",
    badgeCountKey: "activeIncidents",
  },
  {
    label: "Work Orders & Repairs",
    to: "/repair-management",
    icon: Wrench,
    eyebrow: "Authority",
    description:
      "Coordinate field work orders, assign engineers, and monitor repair completion progress.",
    badgeCountKey: "openRepairs",
  },
  {
    label: "Engineer Management",
    to: "/authority?tab=engineers",
    icon: Users,
    eyebrow: "Authority",
    description:
      "Register municipal field engineers, review zones, and dispatch citizen complaint work orders.",
  },
  {
    label: "Alerts",
    to: "/alerts",
    icon: BellRing,
    eyebrow: "Authority",
    description:
      "Review system warnings, acknowledge priority alerts, and inspect impacted locations.",
    badgeCountKey: "openAlerts",
  },
  {
    label: "Critical Facilities",
    to: "/critical-facilities",
    icon: Building2,
    eyebrow: "Authority",
    description:
      "Ensure hospitals, schools, and essential public utilities maintain safe water pressure.",
  },
];

export const ENGINEER_NAV_ITEMS: NavItem[] = [
  {
    label: "My Dashboard",
    to: "/engineer",
    icon: LayoutDashboard,
    eyebrow: "Field Engineer",
    description:
      "Overview of assigned field work orders, target deadlines, and unread dispatch alerts.",
  },
  {
    label: "My Work Orders",
    to: "/engineer?tab=work-orders",
    icon: ClipboardList,
    eyebrow: "Field Engineer",
    description:
      "Accept assignments, log site arrival, submit inspection findings, and record repairs.",
  },
  {
    label: "Network",
    to: "/network",
    icon: Network,
    eyebrow: "Field Engineer",
    description:
      "Geographical map and simulation workspace for inspecting pipelines and isolation valves.",
  },
  {
    label: "Notifications",
    to: "/engineer?tab=notifications",
    icon: Bell,
    eyebrow: "Field Engineer",
    description:
      "View work order assignments and rework notifications from municipal authority.",
  },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "NAVIGATION",
    items: AUTHORITY_NAV_ITEMS,
  },
];

export const NAV_ITEMS: NavItem[] = AUTHORITY_NAV_ITEMS;
