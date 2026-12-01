export type DataProvenance =
  | "SIMULATED"
  | "ESTIMATED"
  | "IMPORTED"
  | "OBSERVED"
  | "MANUAL"
  | "PENDING_VALIDATION";

export type AssetStatus =
  | "Operational"
  | "Degraded"
  | "Suspected Burst"
  | "Isolated"
  | "Closed"
  | "Open"
  | "Maintenance"
  | "Offline";

export interface Junction {
  id: string;
  label: string;
  zone: string;
  x: number;
  y: number;
  elevationM: number;
  baseDemandLps: number;
  pressureM: number;
  baselinePressureM: number;
  status: AssetStatus;
  criticalFacilityId?: string;
  provenance: DataProvenance;
}

export interface Reservoir {
  id: string;
  name: string;
  x: number;
  y: number;
  headM: number;
  capacityML: number;
  outflowLps: number;
  status: AssetStatus;
  provenance: DataProvenance;
}

export interface Pump {
  id: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  x: number;
  y: number;
  headGainM: number;
  flowLps: number;
  powerKw: number;
  status: AssetStatus;
  provenance: DataProvenance;
}

export interface Pipeline {
  id: string;
  name: string;
  startNodeId: string;
  endNodeId: string;
  lengthM: number;
  diameterMm: number;
  material: "Ductile Iron" | "HDPE" | "Cast Iron" | "DI / Cement Lined" | "PVC";
  roughness: number;
  flowLps: number;
  velocityMs: number;
  zone: string;
  status: AssetStatus;
  installYear: number;
  provenance: DataProvenance;
}

export interface Valve {
  id: string;
  name: string;
  pipeId: string;
  type: "Gate" | "Butterfly" | "PRV" | "Check";
  x: number;
  y: number;
  diameterMm: number;
  state: "Open" | "Closed" | "Throttled" | "Inoperable";
  zone: string;
  operability: "Verified" | "Stuck" | "Manual Only";
  provenance: DataProvenance;
}

export type SensorStatus = "Normal" | "Warning" | "Critical" | "Offline";
export type SensorParameter = "Pressure" | "Flow";

export interface SensorSeriesPoint {
  time: string;
  simulatedValue: number;
  expectedBaseline: number;
}

export interface Sensor {
  id: string;
  connectedNodeId: string;
  zone: string;
  parameter: SensorParameter;
  unit: string;
  currentValue: number | null;
  normalMin: number;
  normalMax: number;
  status: SensorStatus;
  lastObservation: string;
  history: SensorSeriesPoint[];
  provenance: DataProvenance;
}

export type FacilityCategory =
  | "Hospital"
  | "School"
  | "Emergency Facility"
  | "Healthcare Clinic"
  | "Civic Utility";

export interface Facility {
  id: string;
  name: string;
  category: FacilityCategory;
  connectedNodeId: string;
  zone: string;
  currentPressureM: number;
  minRequiredPressureM: number;
  priorityTier: "Tier 1 — Life Safety" | "Tier 2 — Essential Public" | "Tier 3 — Civic";
  protectionStatus: "Protected" | "At Risk" | "Constraint Violated";
  populationServed: number;
  notes: string;
  provenance: DataProvenance;
}

export type Severity = "Critical" | "High" | "Medium" | "Low";

export type IncidentStatus =
  | "Alert Generated"
  | "Authority Notified"
  | "Acknowledged"
  | "Inspection Required"
  | "Repair Assigned"
  | "Repair in Progress"
  | "Resolved"
  | "Verification Pending"
  | "Verified";

export interface IncidentTimelineItem {
  id: string;
  timestamp: string;
  title: string;
  detail: string;
  actor: string;
  provenance: DataProvenance;
}

export interface BurstCandidate {
  pipeId: string;
  location: string;
  zone: string;
  confidencePct: number;
  pressureDeviationM: number;
  baselinePressureM: number;
  observedFlowDeltaLps: number;
  estimatedImpact: string;
  supportingEvidence: string[];
  rankingRationale: string;
  investigationStatus: "Primary Suspect" | "Secondary Candidate" | "Monitored";
  provenance: DataProvenance;
}

export interface Incident {
  id: string;
  title: string;
  suspectedPipeId: string;
  location: string;
  zone: string;
  severity: Severity;
  confidencePct: number;
  estimatedWaterLossLps: number;
  estimatedDailyLossML: number;
  estimatedImpactSummary: string;
  detectedAt: string;
  status: IncidentStatus;
  affectedNodeIds: string[];
  affectedFacilityIds: string[];
  assignedEngineer?: string;
  supportingEvidence: string[];
  recommendedSteps: string[];
  candidates: BurstCandidate[];
  timeline: IncidentTimelineItem[];
  provenance: DataProvenance;
}

export type ScenarioType = "DO_NOTHING" | "NEAREST_VALVE" | "AQUAPILOT_RECOMMENDATION";
export type ScenarioFeasibility = "Feasible" | "Rejected" | "Suboptimal" | "Not Evaluated";

export interface FacilityScenarioImpact {
  facilityId: string;
  facilityName: string;
  nodeId: string;
  predictedPressureM: number;
  minRequiredM: number;
  compliant: boolean;
}

export interface Scenario {
  id: string;
  incidentId: string;
  type: ScenarioType;
  label: string;
  subtitle: string;
  valveIds: string[];
  valveSelectionLabel: string;
  estimatedWaterLossLps: number;
  predictedPressureDropM: number;
  affectedNodeIds: string[];
  affectedCustomersEstimate: number;
  criticalFacilityMinPressureM: number;
  facilityImpacts: FacilityScenarioImpact[];
  feasibility: ScenarioFeasibility;
  rejectionReason?: string;
  decisionBadge: "Recommended" | "Rejected" | "Baseline Risk" | "Unavailable";
  explanation: string;
  isolatedPipeIds: string[];
  depressurizedNodeIds: string[];
  provenance: DataProvenance;
}

export type AlertStatus = "Unacknowledged" | "Acknowledged" | "Dispatched" | "Closed";

export interface Alert {
  id: string;
  incidentId: string;
  title: string;
  suspectedPipeId: string;
  zone: string;
  severity: Severity;
  confidencePct: number;
  createdAt: string;
  status: AlertStatus;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  evidenceSummary: string;
  affectedArea: string;
  potentiallyAffectedFacilityIds: string[];
  recommendedAction: string;
  provenance: DataProvenance;
}

export type RepairStatus =
  | "Queued"
  | "Crew Assigned"
  | "Excavation & Isolation"
  | "Pipe Repair Active"
  | "Pressure Testing"
  | "Completed";

export interface Repair {
  id: string;
  incidentId: string;
  pipelineId: string;
  zone: string;
  priority: "P1 — Immediate" | "P2 — Urgent" | "P3 — Scheduled";
  assignedEngineer: string;
  crewName: string;
  status: RepairStatus;
  reportedDate: string;
  estimatedCompletion: string;
  notes: string;
  timeline: { step: string; timestamp: string; completed: boolean }[];
  provenance: DataProvenance;
}

export interface DatasetRecord {
  id: string;
  name: string;
  category:
    | "Network Model"
    | "Pipelines"
    | "Junctions"
    | "Valves"
    | "Reservoirs & Pumps"
    | "Sensor Records"
    | "Critical Facilities";
  recordCount: number;
  sourceLabel: string;
  status: DataProvenance;
  lastUpdated: string;
  notes: string;
}

export interface NetworkModelInfo {
  id: string;
  name: string;
  zoneLabel: string;
  isDemo: boolean;
  description: string;
  junctionCount: number;
  pipeCount: number;
  valveCount: number;
  reservoirCount: number;
  pumpCount: number;
  sensorCount: number;
  facilityCount: number;
}

export interface ActivityEvent {
  id: string;
  type:
    | "Anomaly Detected"
    | "Incident Generated"
    | "Engineer Acknowledged"
    | "Scenario Evaluated"
    | "Repair Completed";
  timestamp: string;
  title: string;
  detail: string;
  route: string;
  provenance: DataProvenance;
}

export interface EngineerProfile {
  id: string;
  name: string;
  role: string;
  zoneCoverage: string;
  availability: "Available" | "On Field Duty" | "Standby";
}

export interface PlatformSettings {
  activeNetworkId: string;
  defaultMinHospitalPressureM: number;
  defaultMinSchoolPressureM: number;
  defaultMinEmergencyPressureM: number;
  pressureDeviationThresholdM: number;
  flowSpikeThresholdPct: number;
  autoRefreshIntervalSec: number;
  showProvenanceBadges: boolean;
  compactDensity: boolean;
  operatorName: string;
  operatorRole: string;
  operatorUnit: string;
  dataSourceMode: "SIMULATED_DEMO" | "HYBRID_API_PREVIEW";
}
