"use client";
import { useEffect, useRef } from "react";
import { sourceIndex, type Packet, type SourceRef } from "@/lib/domain";
export function SourceDrawer({
  packet,
  reference,
  onClose,
}: {
  packet: Packet;
  reference: SourceRef | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const target = reference
    ? sourceIndex(packet).get(
        `${reference.source_id}\u0000${reference.span_id}`,
      )
    : null;
  useEffect(() => {
    if (!reference) return;
    const trigger = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      trigger?.focus();
    };
  }, [reference]);
  return (
    <dialog
      ref={dialog}
      className="source-drawer"
      aria-labelledby="source-title"
      onKeyDown={(event) => {
        // The close control is the only tab stop. Keep Tab/Shift+Tab in the drawer,
        // including when initial focus is on its non-tabbable title.
        if (event.key === "Tab") {
          event.preventDefault();
          closeButton.current?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="drawer-header">
        <p className="eyebrow">Evidence source · synthetic</p>
        <button ref={closeButton} onClick={onClose}>
          Close source
        </button>
      </header>
      <h2 id="source-title" ref={heading} tabIndex={-1}>
        {target?.source.title ?? "Source unavailable"}
      </h2>
      {target ? (
        <>
          <p className="muted">
            Version {target.source.version} · {target.source.date} ·{" "}
            {target.source.authority.replaceAll("_", " ")}
            <span className="detail">
              The selected passage appears first. Other passages provide
              context.
            </span>
          </p>
          {[
            target.span,
            ...target.source.spans.filter((span) => span.id !== target.span.id),
          ].map((span) => (
            <section
              key={span.id}
              className={`source-span ${span.id === reference?.span_id ? "cited" : ""}`}
            >
              <h3>
                {span.id}
                {span.id === reference?.span_id ? " · selected passage" : ""}
              </h3>
              <p>{span.text}</p>
            </section>
          ))}
          <p className="notice">
            A resolved reference establishes that the span exists. Its relevance
            and meaning still require review.
          </p>
        </>
      ) : (
        <p role="alert">
          The cited source span does not resolve. Treat this finding as
          unresolved.
        </p>
      )}
    </dialog>
  );
}
