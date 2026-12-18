// Public navigation metadata only. No findings, expected answers or evaluation labels.
export const APPROVED_CASES = [
  { id: "quality-regression", label: "Quality regression" },
  { id: "supported-pilot", label: "Supported pilot" },
  { id: "missing-evidence", label: "Missing evidence" },
] as const;
export type ApprovedCaseId = (typeof APPROVED_CASES)[number]["id"];
export const caseLabel = (id: string) =>
  APPROVED_CASES.find((entry) => entry.id === id)?.label ?? "Evidence review";
