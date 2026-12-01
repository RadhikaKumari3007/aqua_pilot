import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Info,
  Upload,
  X,
} from "lucide-react";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { cn } from "@/lib/utils";
import { validateInpFile, type InpValidationResult } from "@/utils/inpValidator";

interface InpUploadButtonProps {
  label?: string;
  variant?: "compact" | "primary" | "secondary";
  className?: string;
}

export default function InpUploadButton({
  label = "Upload .inp",
  variant = "secondary",
  className,
}: InpUploadButtonProps) {
  const { stageUploadedInpDataset } = useAquaPilot();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<InpValidationResult | null>(null);
  const [isReading, setIsReading] = useState(false);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsReading(true);
    try {
      const validation = await validateInpFile(file);
      setResult(validation);
      if (validation.ok) {
        const assetEstimate =
          validation.junctionCount +
          validation.pipeCount +
          validation.valveCount +
          validation.reservoirCount +
          validation.pumpCount;
        stageUploadedInpDataset(
          validation.fileName,
          validation.summaryNotes,
          assetEstimate > 0 ? assetEstimate : validation.lineCount,
        );
      }
    } catch {
      setResult({
        ok: false,
        fileName: file.name,
        lineCount: 0,
        junctionCount: 0,
        pipeCount: 0,
        valveCount: 0,
        reservoirCount: 0,
        pumpCount: 0,
        detectedSections: [],
        message: `Unable to read "${file.name}" locally.`,
        summaryNotes: "",
      });
    } finally {
      setIsReading(false);
      e.target.value = "";
    }
  };

  const buttonClasses =
    variant === "primary"
      ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan hover:bg-aqua-cyan/25 px-3 py-1.5 text-[11px]"
      : variant === "compact"
        ? "h-8 border-aqua-line bg-aqua-panel text-aqua-cyan hover:border-aqua-cyan/50 hover:bg-aqua-elevated px-2.5 text-[11px]"
        : "border-aqua-line bg-aqua-elevated text-aqua-ink hover:border-aqua-cyan/50 hover:text-aqua-cyan px-2.5 py-1.5 text-[11px]";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setResult(null);
          setOpen(true);
        }}
        title="Stage an EPANET (.inp) network file"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border font-mono font-medium transition-colors whitespace-nowrap",
          buttonClasses,
          className,
        )}
      >
        <Upload className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Stage EPANET .inp file"
        >
          <div className="w-full max-w-lg rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-aqua-line/80 pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-aqua-cyan">
                  EPANET Network Model Staging
                </p>
                <h3 className="mt-1 text-base font-bold text-aqua-ink">
                  Upload EPANET (.inp) File
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close EPANET upload modal"
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted hover:text-aqua-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="flex items-start gap-2 rounded-md border border-aqua-amber/35 bg-aqua-amber/10 p-3 text-aqua-muted">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-aqua-amber" />
                <span>
                  Phase 1 checks file extension and EPANET sections (
                  <code className="font-mono text-aqua-cyan">[JUNCTIONS]</code>,{" "}
                  <code className="font-mono text-aqua-cyan">[PIPES]</code>)
                  locally and stages the dataset as{" "}
                  <strong className="text-aqua-amber">PENDING VALIDATION</strong>
                  . Hydraulic solving requires backend WNTR connection.
                </span>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-aqua-cyan/40 bg-aqua-deep/70 px-4 py-7 text-center transition-colors hover:border-aqua-cyan hover:bg-aqua-elevated/40">
                <FileUp className="h-7 w-7 text-aqua-cyan" />
                <span className="mt-2 font-medium text-aqua-ink">
                  {isReading
                    ? "Inspecting EPANET file..."
                    : "Choose an EPANET (.inp) network file"}
                </span>
                <span className="mt-1 font-mono text-[10.5px] text-aqua-muted">
                  Accepted format: ASCII .inp (EPANET 2.x)
                </span>
                <input
                  type="file"
                  accept=".inp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              {result && (
                <div
                  className={cn(
                    "space-y-2.5 rounded-lg border p-3.5",
                    result.ok
                      ? "border-aqua-emerald/40 bg-aqua-emerald/10"
                      : "border-aqua-critical/40 bg-aqua-critical/10",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {result.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-aqua-emerald" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-aqua-critical" />
                    )}
                    <p
                      className={cn(
                        "leading-relaxed",
                        result.ok ? "text-aqua-emerald" : "text-aqua-critical",
                      )}
                    >
                      {result.message}
                    </p>
                  </div>

                  {result.ok && (
                    <div className="grid grid-cols-2 gap-2 border-t border-aqua-line/60 pt-2.5 sm:grid-cols-4">
                      <div className="rounded bg-aqua-deep/80 px-2.5 py-1.5">
                        <span className="block font-mono text-[9.5px] uppercase text-aqua-muted">
                          Junctions
                        </span>
                        <span className="numeric font-mono text-xs font-bold text-aqua-ink">
                          {result.junctionCount}
                        </span>
                      </div>
                      <div className="rounded bg-aqua-deep/80 px-2.5 py-1.5">
                        <span className="block font-mono text-[9.5px] uppercase text-aqua-muted">
                          Pipes
                        </span>
                        <span className="numeric font-mono text-xs font-bold text-aqua-ink">
                          {result.pipeCount}
                        </span>
                      </div>
                      <div className="rounded bg-aqua-deep/80 px-2.5 py-1.5">
                        <span className="block font-mono text-[9.5px] uppercase text-aqua-muted">
                          Valves
                        </span>
                        <span className="numeric font-mono text-xs font-bold text-aqua-ink">
                          {result.valveCount}
                        </span>
                      </div>
                      <div className="rounded bg-aqua-deep/80 px-2.5 py-1.5">
                        <span className="block font-mono text-[9.5px] uppercase text-aqua-muted">
                          Res / Tanks
                        </span>
                        <span className="numeric font-mono text-xs font-bold text-aqua-ink">
                          {result.reservoirCount}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between border-t border-aqua-line/70 pt-3">
                <Link
                  to="/data-management"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-aqua-cyan hover:underline"
                >
                  Open Data Management
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 font-mono text-[11px] text-aqua-ink hover:border-aqua-cyan/40"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
