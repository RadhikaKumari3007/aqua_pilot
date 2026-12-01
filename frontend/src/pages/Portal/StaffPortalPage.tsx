import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Droplets,
  HardHat,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { authorityApi } from "@/services/authorityApi";
import { engineerApi } from "@/services/engineerApi";

type StaffRole = "authority" | "engineer";

export default function StaffPortalPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramRole = searchParams.get("role");
  const initialRole: StaffRole | null =
    paramRole === "authority" || paramRole === "engineer" ? paramRole : null;

  const [selectedRole, setSelectedRole] = useState<StaffRole | null>(initialRole);

  // Authority login fields
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");

  // Engineer login fields
  const [engineerId, setEngineerId] = useState("");
  const [engineerPassword, setEngineerPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const existingAuthority = authorityApi.getStoredSession();
  const existingEngineer = engineerApi.getStoredSession();

  const handleSelectRole = (role: StaffRole) => {
    setSelectedRole(role);
    setErrorMsg(null);
    setSearchParams({ role }, { replace: true });
  };

  const handleAuthoritySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!authUsername.trim() || !authPassword) {
      setErrorMsg("Enter both authority username and password.");
      return;
    }
    setLoading(true);
    try {
      await authorityApi.login(authUsername.trim(), authPassword);
      navigate("/authority", { replace: true });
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

  const handleEngineerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!engineerId.trim() || !engineerPassword) {
      setErrorMsg("Enter both your Engineer ID and password.");
      return;
    }
    setLoading(true);
    try {
      await engineerApi.login(engineerId.trim(), engineerPassword);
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
      <div className="w-full max-w-lg rounded-xl border border-aqua-line bg-aqua-panel p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-aqua-line/80 pb-4">
          <span className="grid h-10 w-10 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
            <Droplets className="h-5 w-5" />
          </span>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-aqua-cyan">
              AquaPilot · Internal Staff Portal
            </p>
            <h1 className="text-lg font-bold text-aqua-ink">
              Municipal & Field Operations Access
            </h1>
          </div>
        </div>

        {/* Active session quick resume on refresh */}
        {(existingAuthority || existingEngineer) && (
          <div className="mt-4 space-y-2 rounded-lg border border-aqua-emerald/40 bg-aqua-emerald/10 p-3 text-xs">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-emerald">
              Active Staff Session Detected
            </p>
            <div className="flex flex-wrap gap-2">
              {existingAuthority && (
                <Link
                  to="/authority"
                  className="inline-flex items-center gap-1.5 rounded border border-aqua-emerald/50 bg-aqua-deep px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-emerald hover:border-aqua-emerald"
                >
                  Continue as Authority ({existingAuthority.username})
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              {existingEngineer && (
                <Link
                  to="/engineer"
                  className="inline-flex items-center gap-1.5 rounded border border-aqua-cyan/50 bg-aqua-deep px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:border-aqua-cyan"
                >
                  Continue as Engineer ({existingEngineer.engineerId})
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Role Selector */}
        <div className="mt-5">
          <p className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-aqua-muted">
            Select Staff Role
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleSelectRole("authority")}
              className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                selectedRole === "authority"
                  ? "border-aqua-cyan bg-aqua-cyan/15 text-aqua-ink"
                  : "border-aqua-line bg-aqua-deep/70 text-aqua-muted hover:border-aqua-cyan/50 hover:text-aqua-ink"
              }`}
            >
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-aqua-cyan" />
              <div>
                <span className="block text-sm font-bold text-aqua-ink">
                  Authority
                </span>
                <span className="mt-0.5 block text-[11px] text-aqua-muted">
                  Triage complaints, assign engineers, approve repairs & close work
                  orders
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectRole("engineer")}
              className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                selectedRole === "engineer"
                  ? "border-aqua-cyan bg-aqua-cyan/15 text-aqua-ink"
                  : "border-aqua-line bg-aqua-deep/70 text-aqua-muted hover:border-aqua-cyan/50 hover:text-aqua-ink"
              }`}
            >
              <HardHat className="mt-0.5 h-5 w-5 shrink-0 text-aqua-cyan" />
              <div>
                <span className="block text-sm font-bold text-aqua-ink">
                  Field Engineer
                </span>
                <span className="mt-0.5 block text-[11px] text-aqua-muted">
                  Accept work orders, inspect site, log repairs & upload evidence
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* Role Login Forms */}
        {selectedRole === "authority" && (
          <div className="mt-5 border-t border-aqua-line/80 pt-5">
            <h2 className="text-base font-bold text-aqua-ink">Authority Login</h2>
            <form
              onSubmit={(e) => void handleAuthoritySubmit(e)}
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="authority-username"
                  className="mb-1.5 block text-xs font-semibold text-aqua-ink"
                >
                  Username
                </label>
                <input
                  id="authority-username"
                  type="text"
                  autoComplete="username"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="authority"
                  className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-sm text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="authority-password"
                  className="mb-1.5 block text-xs font-semibold text-aqua-ink"
                >
                  Password
                </label>
                <input
                  id="authority-password"
                  type="password"
                  autoComplete="current-password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Enter authority password"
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
                  <Lock className="h-4 w-4" />
                )}
                <span>
                  {loading ? "Signing In..." : "Sign In to Authority Dashboard"}
                </span>
              </button>
            </form>

            <div className="mt-4 rounded-md border border-aqua-line/80 bg-aqua-deep/70 p-3 text-[11px] text-aqua-muted">
              <p className="font-mono text-[10px] uppercase text-aqua-cyan">
                Prototype Credentials
              </p>
              <p className="mt-1">
                Username:{" "}
                <code className="font-mono text-aqua-ink">authority</code> ·
                Password:{" "}
                <code className="font-mono text-aqua-ink">aquapilot-auth</code>
              </p>
            </div>
          </div>
        )}

        {selectedRole === "engineer" && (
          <div className="mt-5 border-t border-aqua-line/80 pt-5">
            <h2 className="text-base font-bold text-aqua-ink">Engineer Login</h2>
            <form
              onSubmit={(e) => void handleEngineerSubmit(e)}
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="engineer-id-input"
                  className="mb-1.5 block text-xs font-semibold text-aqua-ink"
                >
                  Engineer ID (or Registered Name)
                </label>
                <input
                  id="engineer-id-input"
                  name="engineer_id"
                  type="text"
                  autoComplete="off"
                  value={engineerId}
                  onChange={(e) => setEngineerId(e.target.value)}
                  placeholder="e.g. ENG-0001 or full name"
                  className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-sm text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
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
                  name="engineer_password"
                  type="password"
                  autoComplete="new-password"
                  value={engineerPassword}
                  onChange={(e) => setEngineerPassword(e.target.value)}
                  placeholder="Default: aquapilot-eng"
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
                <span>
                  {loading ? "Signing In..." : "Sign In to Engineer Dashboard"}
                </span>
              </button>
            </form>

            <div className="mt-4 rounded-md border border-aqua-line/80 bg-aqua-deep/70 p-3 text-[11px] text-aqua-muted">
              <p className="font-mono text-[10px] uppercase text-aqua-cyan">
                Engineer Credentials
              </p>
              <p className="mt-1">
                Use the Engineer ID (e.g.{" "}
                <code className="font-mono text-aqua-ink">ENG-0001</code>)
                created by the authority. Default password:{" "}
                <code className="font-mono text-aqua-ink">aquapilot-eng</code>
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-between border-t border-aqua-line/70 pt-3 text-xs text-aqua-muted">
          <Link to="/" className="hover:text-aqua-cyan">
            Engineering Console
          </Link>
          <Link to="/network" className="hover:text-aqua-cyan">
            Network Intelligence
          </Link>
        </div>
      </div>
    </div>
  );
}
