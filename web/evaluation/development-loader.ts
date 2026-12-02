import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  validateReviewInput,
  type ApprovedPacket,
} from "../lib/server/approved-packet";

export const DEVELOPMENT_IDS = Array.from(
  { length: 18 },
  (_, n) => `D${String(n + 1).padStart(2, "0")}`,
);
/** The offline seam never imports an answer key or acceptance data. Metadata is discarded. */
export async function loadDevelopmentInput(
  caseId: string,
): Promise<ApprovedPacket> {
  if (!DEVELOPMENT_IDS.includes(caseId))
    throw new Error("Not an allowed development case.");
  const rows: unknown = JSON.parse(
    await readFile(
      fileURLToPath(
        new URL("../../evaluation/development.json", import.meta.url),
      ),
      "utf8",
    ),
  );
  if (!Array.isArray(rows)) throw new Error("Invalid development input file.");
  const matches = rows.filter(
    (row) => row && typeof row === "object" && row.case_id === caseId,
  );
  if (matches.length !== 1)
    throw new Error("Development case missing or duplicated.");
  return validateReviewInput(matches[0].packet);
}
