import { NavLink } from "react-router-dom";
import { Droplets, FileWarning, Home, Search } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export default function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-aqua-bg text-aqua-ink">
      <header className="sticky top-0 z-20 border-b border-aqua-line bg-[#07111F]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
              <Droplets className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-sm font-bold leading-tight text-aqua-ink">
                AquaPilot
              </span>
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-aqua-cyan">
                Citizen Water Portal
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5" aria-label="Public portal navigation">
            <NavLink
              to="/public"
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "border-aqua-cyan/40 bg-aqua-cyan/15 text-aqua-cyan"
                    : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink",
                )
              }
            >
              <Home className="h-3.5 w-3.5" />
              <span>Portal</span>
            </NavLink>
            <NavLink
              to="/report"
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "border-aqua-cyan/40 bg-aqua-cyan/15 text-aqua-cyan"
                    : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink",
                )
              }
            >
              <FileWarning className="h-3.5 w-3.5" />
              <span>Report</span>
            </NavLink>
            <NavLink
              to="/track"
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "border-aqua-cyan/40 bg-aqua-cyan/15 text-aqua-cyan"
                    : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink",
                )
              }
            >
              <Search className="h-3.5 w-3.5" />
              <span>Track</span>
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </div>
  );
}
