import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BellRing,
  Building2,
  ClipboardList,
  Database,
  FileBarChart2,
  FolderUp,
  GitCompare,
  LayoutDashboard,
  Microscope,
  Network,
  Radar,
  Settings,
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

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "COMMAND",
    items: [
      {
        label: "Overview",
        to: "/",
        icon: LayoutDashboard,
        eyebrow: "Command",
        description:
          "Water Network Command Centre for monitoring simulated network conditions, suspected failures, and intervention readiness.",
      },
      {
        label: "Network Map",
        to: "/network-map",
        icon: Network,
        eyebrow: "Command",
        description:
          "Interactive engineering schematic of reservoirs, pumps, junctions, pipelines, valves, sensors, and protected facilities.",
      },
      {
        label: "Network Simulation",
        to: "/network",
        icon: Activity,
        eyebrow: "Command",
        description:
          "EPANET (.inp) network map, simulated hydraulic failure analysis, valve-isolation comparison, and complaint proximity.",
      },
      {
        label: "Live Monitoring",
        to: "/monitoring",
        icon: Activity,
        eyebrow: "Command",
        description:
          "Simulated pressure and flow observation explorer with sensor status filtering and baseline deviation charts.",
      },
    ],
  },
  {
    label: "INTELLIGENCE",
    items: [
      {
        label: "Burst Detection",
        to: "/burst-detection",
        icon: Radar,
        eyebrow: "Intelligence",
        description:
          "Prototype hydraulic anomaly investigation and ranked candidate burst pipeline analysis.",
      },
      {
        label: "Incident Analysis",
        to: "/incident-analysis",
        icon: Microscope,
        eyebrow: "Intelligence",
        description:
          "Engineering investigation workspace detailing suspected pipe evidence, affected nodes, critical facilities, and timeline.",
      },
      {
        label: "Decision Arena",
        to: "/decision-arena",
        icon: GitCompare,
        eyebrow: "Intelligence",
        description:
          "Evaluate alternative valve-isolation strategies against water loss, customer impact, and critical facility constraints.",
      },
    ],
  },
  {
    label: "RESPONSE",
    items: [
      {
        label: "Incidents",
        to: "/incidents",
        icon: ClipboardList,
        eyebrow: "Response",
        description:
          "Lifecycle register for tracking suspected and field-confirmed water network incidents from detection to verification.",
        badgeCountKey: "activeIncidents",
      },
      {
        label: "Alerts",
        to: "/alerts",
        icon: BellRing,
        eyebrow: "Response",
        description:
          "Authority response and advisory dashboard for acknowledging alerts, reviewing evidence, and coordinating actions.",
        badgeCountKey: "openAlerts",
      },
      {
        label: "Repair Management",
        to: "/repair-management",
        icon: Wrench,
        eyebrow: "Response",
        description:
          "Field engineering work-order queue for crew assignment, repair priority tracking, and restoration timelines.",
        badgeCountKey: "openRepairs",
      },
    ],
  },
  {
    label: "ASSURANCE",
    items: [
      {
        label: "Critical Facilities",
        to: "/critical-facilities",
        icon: Building2,
        eyebrow: "Assurance",
        description:
          "Protected essential infrastructure mapped to hydraulic network connection nodes and minimum service-pressure thresholds.",
      },
      {
        label: "Reports",
        to: "/reports",
        icon: FileBarChart2,
        eyebrow: "Assurance",
        description:
          "Demonstrative analytics covering incident trends, estimated water loss, pressure stability, and response times.",
      },
      {
        label: "Network Data Intelligence",
        to: "/network-data",
        icon: FolderUp,
        eyebrow: "Assurance",
        description:
          "Upload GeoJSON, Shapefile (.zip), KML, GeoPackage, or CSV/XLSX water infrastructure files to reconstruct topology and audit readiness.",
      },
      {
        label: "Data Management",
        to: "/data-management",
        icon: Database,
        eyebrow: "Assurance",
        description:
          "Inspect asset datasets, provenance classifications, and stage EPANET (.inp) network models for future backend ingestion.",
      },
    ],
  },
  {
    label: "SYSTEM",
    items: [
      {
        label: "Settings",
        to: "/settings",
        icon: Settings,
        eyebrow: "System",
        description:
          "Configure prototype network thresholds, critical facility constraints, alert preferences, and display options.",
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);
