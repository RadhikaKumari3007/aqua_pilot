import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileWarning, Search } from "lucide-react";
import PublicShell from "@/components/public/PublicShell";
import { ReportComplaintContent } from "@/pages/Public/ReportComplaintPage";
import { TrackComplaintContent } from "@/pages/Public/TrackComplaintPage";

export default function PublicPortalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab =
    searchParams.get("tab") === "track" || searchParams.get("id")
      ? "track"
      : "report";
  const [activeTab, setActiveTab] = useState<"report" | "track">(initialTab);
  const [trackedId, setTrackedId] = useState<string>(
    searchParams.get("id") ?? "",
  );

  const switchTab = (tab: "report" | "track", nextId?: string) => {
    setActiveTab(tab);
    if (nextId) {
      setTrackedId(nextId);
      setSearchParams({ tab, id: nextId }, { replace: true });
    } else if (tab === "track" && trackedId) {
      setSearchParams({ tab, id: trackedId }, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  };

  return (
    <PublicShell>
      <div className="space-y-5">
        {/* Citizen Public Portal Tab Switcher */}
        <div
          className="grid grid-cols-2 gap-2 rounded-xl border border-aqua-line bg-aqua-panel p-1.5"
          role="tablist"
          aria-label="Citizen Portal Sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "report"}
            onClick={() => switchTab("report")}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === "report"
                ? "bg-aqua-cyan/20 text-aqua-cyan border border-aqua-cyan/40"
                : "text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            <FileWarning className="h-4 w-4" />
            <span>Submit Complaint</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "track"}
            onClick={() => switchTab("track")}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === "track"
                ? "bg-aqua-cyan/20 text-aqua-cyan border border-aqua-cyan/40"
                : "text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            <Search className="h-4 w-4" />
            <span>Track Complaint</span>
          </button>
        </div>

        {activeTab === "report" ? (
          <ReportComplaintContent
            onTrackComplaint={(id) => switchTab("track", id)}
          />
        ) : (
          <TrackComplaintContent
            initialTrackingId={trackedId}
            onReportAnother={() => switchTab("report")}
          />
        )}
      </div>
    </PublicShell>
  );
}
