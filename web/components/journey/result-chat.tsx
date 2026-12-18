import { useLayoutEffect, useRef, useState } from "react";
import type { Pair } from "@/lib/domain/adaptive";
import type { Study } from "@/lib/domain/adaptive-review";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import type { SourceRef } from "@/lib/domain";
import { guideStudy } from "@/lib/domain/guide-study";
import { labelFor } from "@/lib/domain/guide-evidence";
import { FollowUp, type ChatProps } from "./pilot-guide";
import s from "./result-chat.module.css";

type Props = {
  review: Study | ReviewWorkspace;
  chat: ChatProps;
  openRows?: (pair: Pair) => void;
  openSource?: (ref: SourceRef) => void;
};
export function ResultChat(props: Props) {
  const [visible, show] = useState(false);
  return (
    <>
      <button
        className={s.trigger}
        aria-haspopup="dialog"
        aria-expanded={visible}
        type="button"
        onClick={() => show(true)}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        >
          <path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H10l-6 4v-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
          <path d="M7 9h10m-10 4h6" />
        </svg>
        Chat<span className={s.sr}> about results</span>
        {!!props.chat.thread.turns.length && (
          <span aria-hidden="true" className={s.count}>
            {props.chat.thread.turns.length}
          </span>
        )}
      </button>
      {visible && <Panel {...props} close={() => show(false)} />}
    </>
  );
}
function Panel({
  review,
  chat,
  openRows,
  openSource,
  close,
}: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<Pair>();
  useLayoutEffect(() => select(undefined), [chat.thread.turns]);
  const source = useRef<HTMLDivElement>(null);
  const study = guideStudy(review);
  const view = chat.thread.view;
  const groups =
    [study.primary, ...study.alternatives][view]?.groups ?? study.timeline;
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>("#pilot-follow-up")?.focus({
      preventScroll: true,
    });
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (selected) source.current?.focus();
  }, [selected]);
  const matches = (slice?: string) =>
    selected?.id === "overall" || selected?.label === slice;
  return (
    <dialog
      ref={dialog}
      aria-label="Chat about results"
      className={s.panel}
      onCancel={close}
      onClick={(e) => {
        if (
          e.target === dialog.current &&
          e.clientX < dialog.current!.getBoundingClientRect().left
        )
          close();
      }}
    >
      <div className={s.head}>
        <div>
          <strong>Chat about results</strong>
          <small>{study.initiative.title}</small>
        </div>
        <button type="button" onClick={close} aria-label="Close chat">
          Close
        </button>
      </div>
      <div className={s.body}>
        {selected && (
          <div className={s.source} tabIndex={-1} ref={source}>
            <strong>{labelFor(study, selected)}</strong>
            {"packet" in review
              ? review.packet.metrics
                  .filter((m) => matches(m.slice))
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        close();
                        openSource?.(m.source_refs[0]);
                      }}
                    >
                      View {m.variant} {m.slice} source
                    </button>
                  ))
              : "csv" in review &&
                review.csv.rows
                  .filter((r) => matches(r.metric.slice))
                  .map((r) => (
                    <p key={r.line}>
                      Line {r.line} · <code>{r.raw}</code>
                    </p>
                  ))}
            <button type="button" onClick={() => select(undefined)}>
              Hide sources
            </button>
          </div>
        )}
        <FollowUp
          study={study}
          groups={groups}
          chat={chat}
          inspect={(g) => {
            if (openRows) {
              close();
              openRows(g);
            } else select(g);
          }}
        />
      </div>
    </dialog>
  );
}
