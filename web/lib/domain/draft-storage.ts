import type { DecisionRecord } from "./decision";

export type StoredDecision = DecisionRecord & {
  previous_records: DecisionRecord[];
};
export class DraftConflict extends Error {
  constructor() {
    super(
      "A different draft was saved or cleared in another tab. Your work is preserved. Restore the latest draft before saving, or export your current decision.",
    );
  }
}
export function appendHistory(
  record: DecisionRecord,
  raw: string | null,
): StoredDecision {
  if (raw === null) return { ...record, previous_records: [] };
  const previous = JSON.parse(raw);
  // Preserve old versions verbatim as historical evidence; restoration separately validates them.
  if (
    !previous ||
    typeof previous !== "object" ||
    previous.record_version !== "1.0" ||
    !previous.decision ||
    (previous.previous_records !== undefined &&
      !Array.isArray(previous.previous_records))
  )
    throw new Error(
      "The stored draft is malformed. It has not been overwritten. Export your current work or clear the stored draft explicitly.",
    );
  const { previous_records = [], ...snapshot } = previous;
  return { ...record, previous_records: [...previous_records, snapshot] };
}

// All writers in this app use the same origin/packet Web Lock. Comparison alone
// is not atomic across tabs. If locks are unavailable, offer export, not an unsafe write.
export async function writeDraft(
  key: string,
  expected: string | null,
  record: DecisionRecord | null,
  isCurrent: () => boolean = () => true,
) {
  if (!navigator.locks)
    throw new Error(
      "Safe browser storage is unavailable. Your form is preserved; export your decision instead.",
    );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    return await navigator.locks.request(
      key,
      { signal: controller.signal },
      () => {
        if (!isCurrent())
          throw new Error(
            "Your draft changed before the save completed. Save again to record the latest edits.",
          );
        const current = localStorage.getItem(key);
        if (current !== expected) throw new DraftConflict();
        if (record === null) {
          localStorage.removeItem(key);
          return null;
        }
        const raw = JSON.stringify(appendHistory(record, current));
        localStorage.setItem(key, raw);
        return raw;
      },
    );
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(
        "Browser storage is busy in another tab. Try saving again, or export your current decision.",
      );
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export type DraftState = {
  kind: "editing" | "saving" | "saved" | "export_only";
  record: DecisionRecord | StoredDecision | null;
  message: string;
};
export const initialDraftState: DraftState = {
  kind: "editing",
  record: null,
  message: "No decision saved.",
};
export type DraftEvent =
  | { type: "edit" | "restore" | "external" | "clear" }
  | { type: "prepare"; record: DecisionRecord }
  | { type: "persist"; record: StoredDecision; message: string }
  | { type: "failure" | "message"; message: string };
export function draftTransition(
  state: DraftState,
  event: DraftEvent,
): DraftState {
  switch (event.type) {
    case "edit":
      return { kind: "editing", record: null, message: "Unsaved changes." };
    case "restore":
      return {
        kind: "editing",
        record: null,
        message:
          "Draft restored. Review the inputs and save again before export.",
      };
    case "external":
      return {
        kind: "editing",
        record: null,
        message: new DraftConflict().message,
      };
    case "clear":
      return {
        kind: "editing",
        record: null,
        message: "Stored draft cleared. Current form remains available.",
      };
    case "prepare":
      return {
        kind: "saving",
        record: event.record,
        message: "Saving local draft…",
      };
    case "persist":
      return state.kind === "saving"
        ? { kind: "saved", record: event.record, message: event.message }
        : state;
    case "failure":
      return state.kind === "saving"
        ? { kind: "export_only", record: state.record, message: event.message }
        : { ...state, message: event.message };
    case "message":
      return { ...state, message: event.message };
  }
}
