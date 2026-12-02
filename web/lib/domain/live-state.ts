import type { LiveRequest, LiveResult } from "./live-review";

export type LiveState =
  | { mode: "example" }
  | { mode: "live"; phase: "idle" | "cancelled"; message: string }
  | { mode: "live"; phase: "pending"; request: LiveRequest }
  | { mode: "live"; phase: "complete"; result: LiveResult }
  | { mode: "live"; phase: "error"; message: string };

export type LiveEvent =
  | { type: "mode"; mode: "example" | "live" }
  | { type: "start"; request: LiveRequest }
  | { type: "complete"; requestId: string; result: LiveResult }
  | { type: "error"; requestId: string; message: string }
  | { type: "cancel" };

export function liveTransition(state: LiveState, event: LiveEvent): LiveState {
  if (event.type === "mode")
    return event.mode === "example"
      ? { mode: "example" }
      : {
          mode: "live",
          phase: "idle",
          message: "No live review requested. Your form is preserved.",
        };
  if (event.type === "start")
    return state.mode === "live"
      ? { mode: "live", phase: "pending", request: event.request }
      : state;
  if (event.type === "cancel")
    return state.mode === "live"
      ? {
          mode: "live",
          phase: "cancelled",
          message:
            "Live review cancelled. Your form is preserved. Provider work may already have incurred usage.",
        }
      : state;
  if (
    state.mode !== "live" ||
    state.phase !== "pending" ||
    state.request.request_id !== event.requestId
  )
    return state;
  return event.type === "complete"
    ? { mode: "live", phase: "complete", result: event.result }
    : { mode: "live", phase: "error", message: event.message };
}
