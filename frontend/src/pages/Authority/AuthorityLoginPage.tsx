import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Droplets, Loader2, Lock } from "lucide-react";
import { authorityApi } from "@/services/authorityApi";

export default function AuthorityLoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg("Enter both authority username and password.");
      return;
    }

    setLoading(true);
    try {
      await authorityApi.login(username.trim(), password);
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

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-aqua-bg px-4 py-10 text-aqua-ink">
      <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-aqua-line/80 pb-4">
          <span className="grid h-9 w-9 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
            <Droplets className="h-5 w-5" />
          </span>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-aqua-cyan">
              AquaPilot · Municipal Access
            </p>
            <h1 className="text-lg font-bold text-aqua-ink">
              Authority Login
            </h1>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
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
              value={username}
              onChange={(e) => setUsername(e.target.value)}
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
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
            <span>{loading ? "Signing In..." : "Sign In to Authority Portal"}</span>
          </button>
        </form>

        <div className="mt-5 rounded-md border border-aqua-line/80 bg-aqua-deep/70 p-3 text-[11px] text-aqua-muted">
          <p className="font-mono text-[10px] uppercase text-aqua-cyan">
            Prototype Credentials
          </p>
          <p className="mt-1">
            Username: <code className="font-mono text-aqua-ink">authority</code>{" "}
            · Password:{" "}
            <code className="font-mono text-aqua-ink">aquapilot-auth</code>
          </p>
        </div>

        <div className="mt-4 flex justify-between text-xs text-aqua-muted">
          <Link to="/report" className="hover:text-aqua-cyan">
            Public Complaint Portal
          </Link>
          <Link to="/" className="hover:text-aqua-cyan">
            Engineering Console
          </Link>
        </div>
      </div>
    </div>
  );
}
