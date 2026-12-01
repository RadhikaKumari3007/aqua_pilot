import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Droplets, HardHat, Loader2 } from "lucide-react";
import { engineerApi } from "@/services/engineerApi";

export default function EngineerLoginPage() {
  const navigate = useNavigate();
  const [engineerId, setEngineerId] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!engineerId.trim() || !password) {
      setErrorMsg("Enter both your Engineer ID and password.");
      return;
    }

    setLoading(true);
    try {
      await engineerApi.login(engineerId.trim(), password);
      navigate("/engineer", { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to sign in. Ensure the backend server is running.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-aqua-bg px-4 py-10 text-aqua-ink">
      <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-aqua-line/80 pb-4">
          <span className="grid h-9 w-9 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
            <Droplets className="h-5 w-5" />
          </span>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-aqua-cyan">
              AquaPilot · Field Operations
            </p>
            <h1 className="text-lg font-bold text-aqua-ink">
              Engineer Login
            </h1>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="engineer-id-input"
              className="mb-1.5 block text-xs font-semibold text-aqua-ink"
            >
              Engineer ID
            </label>
            <input
              id="engineer-id-input"
              type="text"
              value={engineerId}
              onChange={(e) => setEngineerId(e.target.value)}
              placeholder="e.g. ENG-0001"
              className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-sm uppercase text-aqua-ink placeholder:normal-case placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="engineer-password-input"
              className="mb-1.5 block text-xs font-semibold text-aqua-ink"
            >
              Password
            </label>
            <input
              id="engineer-password-input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter engineer password"
              className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-sm text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-aqua-critical/45 bg-aqua-critical/10 p-3 text-xs text-aqua-critical"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-aqua-cyan/50 bg-aqua-cyan/20 px-4 py-2.5 text-sm font-semibold text-aqua-cyan hover:bg-aqua-cyan/30 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <HardHat className="h-4 w-4" />
            )}
            <span>{loading ? "Signing In..." : "Sign In to Engineer Portal"}</span>
          </button>
        </form>

        <div className="mt-5 rounded-md border border-aqua-line/80 bg-aqua-deep/70 p-3 text-[11px] text-aqua-muted">
          <p className="font-mono text-[10px] uppercase text-aqua-cyan">
            Engineer Credentials
          </p>
          <p className="mt-1">
            Use the Engineer ID (e.g.{" "}
            <code className="font-mono text-aqua-ink">ENG-0001</code>) created
            by the authority. Default password:{" "}
            <code className="font-mono text-aqua-ink">aquapilot-eng</code>
          </p>
        </div>

        <div className="mt-4 flex justify-between text-xs text-aqua-muted">
          <Link to="/report" className="hover:text-aqua-cyan">
            Public Citizen Portal
          </Link>
          <Link to="/" className="hover:text-aqua-cyan">
            Operations Console
          </Link>
        </div>
      </div>
    </div>
  );
}
