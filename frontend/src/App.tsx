import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "@/components/layout/AppShell";
import { AquaPilotProvider } from "@/context/AquaPilotContext";
import { useBackendHealth } from "@/hooks/useBackendHealth";
import AlertsPage from "@/pages/Alerts/AlertsPage";
import AuthorityDashboardPage from "@/pages/Authority/AuthorityDashboardPage";
import BurstDetectionPage from "@/pages/BurstDetection/BurstDetectionPage";
import CriticalFacilitiesPage from "@/pages/CriticalFacilities/CriticalFacilitiesPage";
import DataManagementPage from "@/pages/DataManagement/DataManagementPage";
import DecisionArenaPage from "@/pages/DecisionArena/DecisionArenaPage";
import EngineerDashboardPage from "@/pages/Engineer/EngineerDashboardPage";
import IncidentAnalysisPage from "@/pages/IncidentAnalysis/IncidentAnalysisPage";
import IncidentsPage from "@/pages/Incidents/IncidentsPage";
import MonitoringPage from "@/pages/Monitoring/MonitoringPage";
import NetworkDataIntelligencePage from "@/pages/NetworkDataIntelligence/NetworkDataIntelligencePage";
import NetworkIntelligencePage from "@/pages/NetworkIntelligence/NetworkIntelligencePage";
import NetworkMapPage from "@/pages/NetworkMap/NetworkMapPage";
import OverviewPage from "@/pages/OverviewPage";
import StaffPortalPage from "@/pages/Portal/StaffPortalPage";
import PublicPortalPage from "@/pages/Public/PublicPortalPage";
import ReportComplaintPage from "@/pages/Public/ReportComplaintPage";
import TrackComplaintPage from "@/pages/Public/TrackComplaintPage";
import RepairManagementPage from "@/pages/RepairManagement/RepairManagementPage";
import ReportsPage from "@/pages/Reports/ReportsPage";
import SettingsPage from "@/pages/Settings/SettingsPage";

export function AppRoutes() {
  const backendStatus = useBackendHealth();

  return (
    <AquaPilotProvider>
      <Routes>
        <Route path="/public" element={<PublicPortalPage />} />
        <Route path="/report" element={<ReportComplaintPage />} />
        <Route path="/track" element={<TrackComplaintPage />} />
        <Route path="/portal" element={<StaffPortalPage />} />
        <Route
          path="/authority/login"
          element={<Navigate to="/portal?role=authority" replace />}
        />
        <Route
          path="/engineer/login"
          element={<Navigate to="/portal?role=engineer" replace />}
        />
        <Route element={<AppShell backendStatus={backendStatus} />}>
          <Route path="/authority" element={<AuthorityDashboardPage />} />
          <Route path="/engineer" element={<EngineerDashboardPage />} />
          <Route path="/" element={<OverviewPage backendStatus={backendStatus} />} />
          <Route path="/network" element={<NetworkIntelligencePage />} />
          <Route path="/network-map" element={<NetworkMapPage />} />
          <Route path="/monitoring" element={<MonitoringPage />} />
          <Route path="/burst-detection" element={<BurstDetectionPage />} />
          <Route path="/incident-analysis" element={<IncidentAnalysisPage />} />
          <Route path="/decision-arena" element={<DecisionArenaPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/incidents/:incidentId" element={<IncidentAnalysisPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/repair-management" element={<RepairManagementPage />} />
          <Route path="/critical-facilities" element={<CriticalFacilitiesPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/network-data" element={<NetworkDataIntelligencePage />} />
          <Route path="/data-management" element={<DataManagementPage />} />
          <Route
            path="/settings"
            element={<SettingsPage backendStatus={backendStatus} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AquaPilotProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
