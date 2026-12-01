import { useState } from "react";
import { Outlet } from "react-router-dom";
import type { BackendHealthStatus } from "@/hooks/useBackendHealth";
import { cn } from "@/lib/utils";
import MobileNav from "./MobileNav";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";

interface AppShellProps {
  backendStatus: BackendHealthStatus;
}

export default function AppShell({ backendStatus }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-aqua-bg text-aqua-ink">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
      />
      <div
        className={cn(
          "transition-[padding] duration-200",
          collapsed ? "md:pl-[76px]" : "md:pl-[252px]",
        )}
      >
        <TopBar backendStatus={backendStatus} />
        <main className="mx-auto w-full max-w-[1600px] px-3 pb-24 pt-4 sm:px-6 md:pb-10 md:pt-5">
          <Outlet />
        </main>
      </div>
      <MobileNav />
    </div>
  );
}
