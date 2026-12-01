export interface InpValidationResult {
  ok: boolean;
  fileName: string;
  lineCount: number;
  junctionCount: number;
  pipeCount: number;
  valveCount: number;
  reservoirCount: number;
  pumpCount: number;
  detectedSections: string[];
  message: string;
  summaryNotes: string;
}

const KNOWN_SECTIONS = [
  "TITLE",
  "JUNCTIONS",
  "RESERVOIRS",
  "TANKS",
  "PIPES",
  "PUMPS",
  "VALVES",
  "DEMANDS",
  "PATTERNS",
  "COORDINATES",
];

function countSectionRows(lines: string[], sectionName: string): number {
  let inSection = false;
  let count = 0;
  const target = `[${sectionName.toUpperCase()}]`;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith(";")) continue;
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      inSection = trimmed.toUpperCase() === target;
      continue;
    }
    if (inSection) count += 1;
  }
  return count;
}

/**
 * Client-side EPANET (.inp) ASCII file syntax & section preview.
 * Does NOT execute hydraulic parsing or WNTR simulation.
 */
export async function validateInpFile(file: File): Promise<InpValidationResult> {
  if (!file.name.toLowerCase().endsWith(".inp")) {
    return {
      ok: false,
      fileName: file.name,
      lineCount: 0,
      junctionCount: 0,
      pipeCount: 0,
      valveCount: 0,
      reservoirCount: 0,
      pumpCount: 0,
      detectedSections: [],
      message: `File "${file.name}" rejected: only EPANET (.inp) ASCII network files are accepted for staging.`,
      summaryNotes: "",
    };
  }

  const text = await file.text();
  const lines = text.split(/\r?\n/);

  const detectedSections = KNOWN_SECTIONS.filter((sec) =>
    new RegExp(`\\[${sec}\\]`, "i").test(text),
  );

  const hasJunctions = detectedSections.includes("JUNCTIONS");
  const hasPipes = detectedSections.includes("PIPES");

  if (!hasJunctions && !hasPipes) {
    return {
      ok: false,
      fileName: file.name,
      lineCount: lines.length,
      junctionCount: 0,
      pipeCount: 0,
      valveCount: 0,
      reservoirCount: 0,
      pumpCount: 0,
      detectedSections,
      message: `"${file.name}" does not contain standard EPANET [JUNCTIONS] or [PIPES] section headers. Not staged.`,
      summaryNotes: "",
    };
  }

  const junctionCount = countSectionRows(lines, "JUNCTIONS");
  const pipeCount = countSectionRows(lines, "PIPES");
  const valveCount = countSectionRows(lines, "VALVES");
  const reservoirCount =
    countSectionRows(lines, "RESERVOIRS") + countSectionRows(lines, "TANKS");
  const pumpCount = countSectionRows(lines, "PUMPS");

  const summaryNotes = `Client-side EPANET check passed (${lines.length} lines · ${junctionCount} junctions, ${pipeCount} pipes, ${valveCount} valves). Staged locally — hydraulic simulation requires backend WNTR ingestion.`;

  return {
    ok: true,
    fileName: file.name,
    lineCount: lines.length,
    junctionCount,
    pipeCount,
    valveCount,
    reservoirCount,
    pumpCount,
    detectedSections,
    message: `"${file.name}" staged with status PENDING VALIDATION. Note: no hydraulic simulation has been executed without the FastAPI/WNTR backend.`,
    summaryNotes,
  };
}
