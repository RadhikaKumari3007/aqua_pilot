import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Droplets,
  HardHat,
  Loader2,
  Lock,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import {
  authorityApi,
  type EngineerSpecialisation,
} from "@/services/authorityApi";
import { engineerApi } from "@/services/engineerApi";

type StaffRole = "authority" | "engineer";

const SAVED_AUTH_CREDS_KEY = "aquapilot_saved_auth_creds";
const SAVED_ENG_CREDS_KEY = "aquapilot_saved_eng_creds";

const SPECIALISATIONS: EngineerSpecialisation[] = [
  "Pipeline Repair",
  "Valve Operations",
  "Leakage Inspection",
  "Electrical and Pump Maintenance",
  "General Maintenance",
];

interface DemoAuthorityOption {
  id: string;
  label: string;
  username: string;
  password: string;
}

interface DemoEngineerOption {
  id: string;
  label: string;
  fullName: string;
  password: string;
  contact: string;
  specialisation: EngineerSpecialisation;
  zone: string;
}

const DEMO_AUTHORITY_PROFILES: DemoAuthorityOption[] = [
  {
    id: "auth-commissioner",
    label: "Municipal Water Commissioner (authority)",
    username: "authority",
    password: "aquapilot-auth",
  },
  {
    id: "auth-supervisor",
    label: "Chief Network Supervisor (authority)",
    username: "authority",
    password: "aquapilot-auth",
  },
  {
    id: "auth-duty",
    label: "Emergency Duty Controller (authority)",
    username: "authority",
    password: "aquapilot-auth",
  },
];

const DEMO_ENGINEER_PROFILES: DemoEngineerOption[] = [
  {
    id: "eng-radhika",
    label: "Radhika — Pipeline Repair (Central Zone)",
    fullName: "radhika",
    password: "aquapilot-eng",
    contact: "9845000001",
    specialisation: "Pipeline Repair",
    zone: "Central Zone",
  },
  {
    id: "eng-santhoshini",
    label: "Santhoshini — Valve Operations (North Zone)",
    fullName: "santhoshini",
    password: "aquapilot-eng",
    contact: "9845000002",
    specialisation: "Valve Operations",
    zone: "North Zone",
  },
  {
    id: "eng-arjun",
    label: "Arjun — Leakage Inspection (South Zone)",
    fullName: "arjun",
    password: "aquapilot-eng",
    contact: "9845000003",
    specialisation: "Leakage Inspection",
    zone: "South Zone",
  },
];

function readSavedCreds(key: string): { id: string; pw: string } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { id: "", pw: "" };
    const parsed = JSON.parse(raw) as { id?: string; pw?: string };
    return { id: parsed.id ?? "", pw: parsed.pw ?? "" };
  } catch {
    return { id: "", pw: "" };
  }
}

export default function StaffPortalPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramRole = searchParams.get("role");
  const initialRole: StaffRole | null =
    paramRole === "authority" || paramRole === "engineer" ? paramRole : null;

  const [selectedRole, setSelectedRole] = useState<StaffRole | null>(initialRole);

  // Saved Authority credentials
  const initialAuth = readSavedCreds(SAVED_AUTH_CREDS_KEY);
  const [selectedDemoAuth, setSelectedDemoAuth] = useState("");
  const [authUsername, setAuthUsername] = useState(initialAuth.id);
  const [authPassword, setAuthPassword] = useState(initialAuth.pw);

  // Saved Engineer credentials & registration mode
  const initialEng = readSavedCreds(SAVED_ENG_CREDS_KEY);
  const [selectedDemoEng, setSelectedDemoEng] = useState("");
  const [engMode, setEngMode] = useState<"login" | "register">("login");
  const [engineerNameOrId, setEngineerNameOrId] = useState(initialEng.id);
  const [engineerPassword, setEngineerPassword] = useState(initialEng.pw);
  const [regContact, setRegContact] = useState("");
  const [regSpec, setRegSpec] = useState<EngineerSpecialisation>("Pipeline Repair");
  const [regZone, setRegZone] = useState("Central Zone");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const existingAuthority = authorityApi.getStoredSession();
  const existingEngineer = engineerApi.getStoredSession();

  // Persist credentials cleanly in localStorage as typed
  useEffect(() => {
    try {
      localStorage.setItem(
        SAVED_AUTH_CREDS_KEY,
        JSON.stringify({ id: authUsername, pw: authPassword }),
      );
    } catch {
      // ignore storage errors
    }
  }, [authUsername, authPassword]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SAVED_ENG_CREDS_KEY,
        JSON.stringify({ id: engineerNameOrId, pw: engineerPassword }),
      );
    } catch {
      // ignore storage errors
    }
  }, [engineerNameOrId, engineerPassword]);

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
    const cleanName = engineerNameOrId.trim();
    if (!cleanName || !engineerPassword) {
      setErrorMsg("Enter both your Engineer Name / ID and password.");
      return;
    }

    setLoading(true);
    try {
      if (engMode === "register") {
        await engineerApi.register({
          full_name: cleanName,
          contact_number: regContact.trim() || "0000000000",
          specialisation: regSpec,
          working_zone: regZone.trim() || "Central Zone",
          availability: "Available",
          password: engineerPassword,
        });
      } else {
        try {
          await engineerApi.login(cleanName, engineerPassword);
        } catch (loginErr) {
          // If user chose one of the built-in 3 demo engineers on a fresh DB, register them automatically so Authority can assign and notify them.
          const demoProfile = DEMO_ENGINEER_PROFILES.find(
            (p) =>
              p.fullName.toLowerCase() === cleanName.toLowerCase() &&
              p.password === engineerPassword,
          );
          if (!demoProfile) throw loginErr;
          await engineerApi.register({
            full_name: demoProfile.fullName,
            contact_number: demoProfile.contact,
            specialisation: demoProfile.specialisation,
            working_zone: demoProfile.zone,
            availability: "Available",
            password: demoProfile.password,
          });
        }
      }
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
                  Continue as Engineer ({existingEngineer.name})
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

        {/* Authority Login Form */}
        {selectedRole === "authority" && (
          <div className="mt-5 border-t border-aqua-line/80 pt-5">
            <h2 className="text-base font-bold text-aqua-ink">Authority Login</h2>
            <form
              onSubmit={(e) => void handleAuthoritySubmit(e)}
              className="mt-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="authority-demo-select"
                  className="mb-1.5 block text-xs font-semibold text-aqua-cyan"
                >
                  Quick Demo Profile (auto-fills credentials)
                </label>
                <select
                  id="authority-demo-select"
                  value={selectedDemoAuth}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedDemoAuth(val);
                    const profile = DEMO_AUTHORITY_PROFILES.find(
                      (p) => p.id === val,
                    );
                    if (profile) {
                      setAuthUsername(profile.username);
                      setAuthPassword(profile.password);
                      setErrorMsg(null);
                    }
                  }}
                  className="h-10 w-full rounded-md border border-aqua-cyan/40 bg-aqua-deep px-3 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  <option value="">-- Choose a demo municipal profile --</option>
                  {DEMO_AUTHORITY_PROFILES.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="authority-username"
                  className="mb-1.5 block text-xs font-semibold text-aqua-ink"
                >
                  Username
                </label>
                <input
                  id="authority-username"
                  name="authority_username"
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
                  name="authority_password"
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
                Credentials Saved Automatically
              </p>
              <p className="mt-1">
                Default: <code className="font-mono text-aqua-ink">authority</code>{" "}
                / <code className="font-mono text-aqua-ink">aquapilot-auth</code>
              </p>
            </div>
          </div>
        )}

        {/* Engineer Login / Registration Form */}
        {selectedRole === "engineer" && (
          <div className="mt-5 border-t border-aqua-line/80 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-aqua-ink">Engineer Login</h2>
              <div className="flex rounded-md border border-aqua-line bg-aqua-deep p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setEngMode("login");
                    setErrorMsg(null);
                  }}
                  className={`rounded px-2.5 py-1 font-mono ${
                    engMode === "login"
                      ? "bg-aqua-cyan/20 text-aqua-cyan"
                      : "text-aqua-muted"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEngMode("register");
                    setErrorMsg(null);
                  }}
                  className={`rounded px-2.5 py-1 font-mono ${
                    engMode === "register"
                      ? "bg-aqua-cyan/20 text-aqua-cyan"
                      : "text-aqua-muted"
                  }`}
                >
                  Register Engineer
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleEngineerSubmit(e)}
              className="mt-4 space-y-3.5"
            >
              {engMode === "login" && (
                <div>
                  <label
                    htmlFor="engineer-demo-select"
                    className="mb-1.5 block text-xs font-semibold text-aqua-cyan"
                  >
                    Quick Demo Engineer (auto-fills password)
                  </label>
                  <select
                    id="engineer-demo-select"
                    value={selectedDemoEng}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedDemoEng(val);
                      const profile = DEMO_ENGINEER_PROFILES.find(
                        (p) => p.id === val,
                      );
                      if (profile) {
                        setEngineerNameOrId(profile.fullName);
                        setEngineerPassword(profile.password);
                        setErrorMsg(null);
                      }
                    }}
                    className="h-10 w-full rounded-md border border-aqua-cyan/40 bg-aqua-deep px-3 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    <option value="">-- Choose a demo field engineer --</option>
                    {DEMO_ENGINEER_PROFILES.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="engineer-id-input"
                  className="mb-1.5 block text-xs font-semibold text-aqua-ink"
                >
                  {engMode === "register"
                    ? "Engineer Full Name *"
                    : "Engineer Name or ID *"}
                </label>
                <input
                  id="engineer-id-input"
                  name="engineer_id"
                  type="text"
                  autoComplete="off"
                  value={engineerNameOrId}
                  onChange={(e) => setEngineerNameOrId(e.target.value)}
                  placeholder="e.g. radhika or ENG-0001"
                  className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-sm text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              {engMode === "register" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-aqua-ink">
                        Contact Number
                      </label>
                      <input
                        type="text"
                        value={regContact}
                        onChange={(e) => setRegContact(e.target.value)}
                        placeholder="Phone number"
                        className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-aqua-ink">
                        Working Zone
                      </label>
                      <input
                        type="text"
                        value={regZone}
                        onChange={(e) => setRegZone(e.target.value)}
                        placeholder="e.g. Central Zone"
                        className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-aqua-ink">
                      Specialisation
                    </label>
                    <select
                      value={regSpec}
                      onChange={(e) =>
                        setRegSpec(e.target.value as EngineerSpecialisation)
                      }
                      className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                    >
                      {SPECIALISATIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="engineer-password-input"
                  className="mb-1.5 block text-xs font-semibold text-aqua-ink"
                >
                  Password *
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
                ) : engMode === "register" ? (
                  <UserPlus className="h-4 w-4" />
                ) : (
                  <HardHat className="h-4 w-4" />
                )}
                <span>
                  {loading
                    ? "Submitting..."
                    : engMode === "register"
                      ? "Register & Enter Engineer Dashboard"
                      : "Sign In to Engineer Dashboard"}
                </span>
              </button>
            </form>

            <div className="mt-4 rounded-md border border-aqua-line/80 bg-aqua-deep/70 p-3 text-[11px] text-aqua-muted">
              <p className="font-mono text-[10px] uppercase text-aqua-cyan">
                Credentials Saved Automatically
              </p>
              <p className="mt-1">
                Sign in with your registered name (e.g.{" "}
                <code className="font-mono text-aqua-ink">radhika</code>) or ID
                (e.g. <code className="font-mono text-aqua-ink">ENG-0001</code>).
                New engineers appear immediately in Authority Assignment. Default
                password:{" "}
                <code className="font-mono text-aqua-ink">aquapilot-eng</code>.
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
