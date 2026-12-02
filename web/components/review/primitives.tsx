import type { ReactNode } from "react";
import type { SourceRef } from "@/lib/domain";
export function StatusLabel({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "danger" | "success";
  children: ReactNode;
}) {
  return (
    <span className={`pill ${tone === "neutral" ? "" : tone}`}>{children}</span>
  );
}
export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span id={id} className="field-error">
      {message}
    </span>
  ) : null;
}
export function SourceLinks({
  references,
  onInspect,
}: {
  references: SourceRef[];
  onInspect: (ref: SourceRef) => void;
}) {
  return (
    <div className="source-links">
      {references.map((ref) => (
        <button
          type="button"
          className="source-link"
          key={`${ref.source_id}-${ref.span_id}`}
          aria-label={`View source ${ref.source_id} / ${ref.span_id}`}
          onClick={() => onInspect(ref)}
        >
          Source {ref.span_id}
        </button>
      ))}
    </div>
  );
}
