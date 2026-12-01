import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  Send,
  X,
} from "lucide-react";
import PublicShell from "@/components/public/PublicShell";
import {
  complaintsApi,
  type ComplaintIssueType,
  type ComplaintRecord,
} from "@/services/complaintsApi";

const ISSUE_TYPES: ComplaintIssueType[] = [
  "Water pipeline leakage",
  "Suspected pipe burst",
  "Water overflow",
  "Low water supply",
  "Other",
];

export function ReportComplaintContent({
  onTrackComplaint,
}: {
  onTrackComplaint?: (trackingId: string) => void;
}) {
  const [issueType, setIssueType] = useState<ComplaintIssueType>(
    "Water pipeline leakage",
  );
  const [locationText, setLocationText] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [description, setDescription] = useState("");
  const [contactNumber, setContactNumber] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<ComplaintRecord | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("GPS is not supported by this browser. Please enter your location manually.");
      return;
    }
    setGpsLoading(true);
    setGpsStatus("Requesting GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        setCoords({ lat, lon });
        if (!locationText.trim()) {
          setLocationText(`GPS: ${lat}, ${lon}`);
        }
        setGpsStatus(`Captured GPS (${lat}, ${lon})`);
        setGpsLoading(false);
      },
      () => {
        setGpsStatus(
          "GPS permission denied or unavailable. Please type the street/landmark manually.",
        );
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!locationText.trim()) {
      setErrorMsg("Please enter the issue location or use GPS location.");
      return;
    }
    if (!description.trim()) {
      setErrorMsg("Please provide a short description of the water problem.");
      return;
    }

    setSubmitting(true);
    try {
      const record = await complaintsApi.submitComplaint({
        issueType,
        locationText,
        description,
        contactNumber,
        latitude: coords?.lat ?? null,
        longitude: coords?.lon ?? null,
        photo: photoFile,
      });
      setSubmitted(record);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to submit complaint. Please ensure the backend server is running.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyId = async () => {
    if (!submitted) return;
    try {
      await navigator.clipboard.writeText(submitted.tracking_id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard unavailable
    }
  };

  const handleResetForm = () => {
    setSubmitted(null);
    setErrorMsg(null);
    setLocationText("");
    setCoords(null);
    setGpsStatus(null);
    setDescription("");
    setContactNumber("");
    clearPhoto();
  };

  return (
    <div className="space-y-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-aqua-cyan">
            Public Service · No Login Required
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-aqua-ink sm:text-2xl">
            Report a Water Issue
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-aqua-muted sm:text-[13px]">
            Report pipeline leaks, suspected bursts, water overflow, or low
            supply directly from your phone or browser.
          </p>
        </div>

        {submitted ? (
          <div className="rounded-xl border border-aqua-emerald/45 bg-aqua-panel p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-aqua-emerald" />
              <div>
                <h2 className="text-base font-bold text-aqua-ink">
                  Complaint Recorded
                </h2>
                <p className="mt-1 text-xs text-aqua-muted">
                  Your report has been saved to the AquaPilot backend database.
                  Save your tracking ID below to check status updates.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-aqua-cyan/35 bg-aqua-deep p-4 sm:flex-row sm:items-center">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-aqua-muted">
                  Complaint Tracking ID
                </span>
                <p className="mt-0.5 font-mono text-2xl font-bold tracking-wider text-aqua-cyan">
                  {submitted.tracking_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyId()}
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-2 font-mono text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Tracking ID
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {onTrackComplaint ? (
                <button
                  type="button"
                  onClick={() => onTrackComplaint(submitted.tracking_id)}
                  className="inline-flex items-center justify-center rounded-md border border-aqua-cyan/45 bg-aqua-cyan/20 px-4 py-2 text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/30"
                >
                  Track This Complaint
                </button>
              ) : (
                <Link
                  to={`/track?id=${encodeURIComponent(submitted.tracking_id)}`}
                  className="inline-flex items-center justify-center rounded-md border border-aqua-cyan/45 bg-aqua-cyan/20 px-4 py-2 text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/30"
                >
                  Track This Complaint
                </Link>
              )}
              <button
                type="button"
                onClick={handleResetForm}
                className="rounded-md border border-aqua-line bg-aqua-deep px-4 py-2 text-xs font-medium text-aqua-muted hover:text-aqua-ink"
              >
                Submit Another Report
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-4 rounded-xl border border-aqua-line bg-aqua-panel p-4 sm:p-6"
          >
            {/* 1. Issue Type */}
            <div>
              <label
                htmlFor="issue-type"
                className="mb-1.5 block text-xs font-semibold text-aqua-ink"
              >
                1. Issue Type <span className="text-aqua-critical">*</span>
              </label>
              <select
                id="issue-type"
                value={issueType}
                onChange={(e) =>
                  setIssueType(e.target.value as ComplaintIssueType)
                }
                className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-sm text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              >
                {ISSUE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Location */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="complaint-location"
                  className="text-xs font-semibold text-aqua-ink"
                >
                  2. Location <span className="text-aqua-critical">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleUseGps}
                  disabled={gpsLoading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/40 bg-aqua-cyan/10 px-2.5 py-1 font-mono text-[11px] font-medium text-aqua-cyan hover:bg-aqua-cyan/20 disabled:opacity-50"
                >
                  {gpsLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5" />
                  )}
                  <span>Use GPS Location</span>
                </button>
              </div>
              <input
                id="complaint-location"
                type="text"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="Street name, cross road, landmark, or area"
                className="h-10 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-sm text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
              />
              {gpsStatus && (
                <p className="mt-1.5 font-mono text-[11px] text-aqua-muted">
                  {gpsStatus}
                </p>
              )}
            </div>

            {/* 3. Photograph */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-aqua-ink">
                3. Photograph (Optional)
              </span>
              {photoPreviewUrl ? (
                <div className="relative overflow-hidden rounded-lg border border-aqua-line bg-aqua-deep p-2">
                  <img
                    src={photoPreviewUrl}
                    alt="Complaint preview"
                    className="max-h-56 w-full rounded object-contain"
                  />
                  <button
                    type="button"
                    onClick={clearPhoto}
                    aria-label="Remove uploaded photograph"
                    className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full border border-aqua-line bg-aqua-bg/90 text-aqua-ink hover:text-aqua-critical"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-aqua-line bg-aqua-deep/70 px-4 py-5 text-xs text-aqua-muted transition-colors hover:border-aqua-cyan/50 hover:text-aqua-ink">
                  <Camera className="h-4 w-4 text-aqua-cyan" />
                  <span>Upload or take a photo (JPG, PNG, WEBP · max 5 MB)</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            {/* 4. Description */}
            <div>
              <label
                htmlFor="complaint-description"
                className="mb-1.5 block text-xs font-semibold text-aqua-ink"
              >
                4. Description <span className="text-aqua-critical">*</span>
              </label>
              <textarea
                id="complaint-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what you observe (e.g., water gushing from main road valve, low pressure since morning)..."
                className="w-full rounded-md border border-aqua-line bg-aqua-deep p-3 text-sm text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
              />
            </div>

            {/* 5. Contact Number */}
            <div>
              <label
                htmlFor="complaint-contact"
                className="mb-1.5 block text-xs font-semibold text-aqua-ink"
              >
                5. Contact Number (Optional)
              </label>
              <input
                id="complaint-contact"
                type="tel"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="Optional phone number for follow-up"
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
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-aqua-cyan/50 bg-aqua-cyan/20 px-4 py-2.5 text-sm font-semibold text-aqua-cyan transition-colors hover:bg-aqua-cyan/30 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Submitting Report...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Submit Complaint</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
  );
}

export default function ReportComplaintPage() {
  return (
    <PublicShell>
      <ReportComplaintContent />
    </PublicShell>
  );
}
