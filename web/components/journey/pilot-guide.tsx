import type { GuideStudy } from "@/lib/domain/guide-study";
import { useLayoutEffect, useRef, useState } from "react";
import type { Dataset, Mapping, Pair } from "@/lib/domain/adaptive";
import type { PilotResult } from "@/lib/domain/pilot-analysis";
import {
  guideRequest,
  profileContext,
  readGuideAnswer,
  type GuideContext,
  type GuideResult,
} from "@/lib/domain/pilot-guide";
import {
  localReply,
  pairs,
  factId,
  labelFor,
  privateDefaults,
  questionContext,
  type GuideThread,
  type Turn,
} from "@/lib/domain/guide-evidence";
import { suggestedQuestions } from "@/lib/domain/adaptive-questions";
import { LIVE_TIMEOUT_MS } from "@/lib/domain/live-review";
import css from "./pilot-guide.module.css";

export type GuideAccess = {
  analysisEnabled: boolean;
  exhausted: boolean;
  onExhausted: () => void;
};
export type ChatProps = GuideAccess & {
  thread: GuideThread;
  update: (thread: GuideThread) => void;
  analysis: PilotResult | null;
};
const errors: Record<string, string> = {
  cooldown: "The shared service is busy. Wait a minute before trying again.",
  pending: "An earlier request is still being checked. Try again later.",
  exhausted: "The shared allowance is used up. You can continue locally.",
  invalid_answer: "The response did not pass the source or format checks.",
  stale: "The submitted evidence is out of date. Check the current preview.",
  timeout: "The request timed out. It may have used the shared allowance.",
  size: "The preview is too large. Shorten the question or omit optional context.",
  unavailable:
    "The service is unavailable. Keep working locally or try again later.",
};
// Mounted only while a specific, immutable preview is open. Any change to
// the preview or navigation discards both the consent and pending response.
function Confirm({
  context,
  access,
  accept,
}: {
  context: GuideContext;
  access: GuideAccess;
  accept: (r: GuideResult) => void;
}) {
  const [consent, check] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, message] = useState("");
  const pending = useRef<AbortController | null>(null);
  const stop = () => {
    pending.current?.abort();
    pending.current = null;
  };
  useLayoutEffect(() => stop, []);
  async function submit() {
    if (
      !consent ||
      !access.analysisEnabled ||
      access.exhausted ||
      pending.current
    )
      return;
    const ctrl = (pending.current = new AbortController());
    setBusy(true);
    check(false);
    message("");
    const timer = setTimeout(() => {
      if (pending.current === ctrl) {
        stop();
        setBusy(false);
        message(errors.timeout);
      }
    }, LIVE_TIMEOUT_MS + 5000);
    try {
      const req = await guideRequest(context);
      if (pending.current !== ctrl) return;
      const response = await fetch("/api/review", {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        headers: {
          "X-Pilot-Analysis": "1",
          "X-Review-Request": "1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(req),
        signal: ctrl.signal,
      });
      const raw = await response.json();
      if (pending.current !== ctrl) return;
      if (!response.ok) {
        if (raw?.error === "exhausted") access.onExhausted();
        message(
          typeof raw?.error === "string" && Object.hasOwn(errors, raw.error)
            ? errors[raw.error]
            : errors.unavailable,
        );
        return;
      }
      try {
        accept(readGuideAnswer(raw, req));
      } catch {
        message(errors.invalid_answer);
      }
    } catch (e) {
      if (pending.current === ctrl)
        message(
          e instanceof Error && e.message === "size"
            ? errors.size
            : errors.unavailable,
        );
    } finally {
      clearTimeout(timer);
      if (pending.current === ctrl) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div className={css.preview}>
      <strong>Review what would be shared</strong>
      <p>
        {context.kind === "setup"
          ? "Column names, types, row count, missing values and distinct counts for the first 24 columns. No sample values."
          : "Your question, numeric criteria, case mix and selected comparisons, plus only the context checked above."}{" "}
        Your file and decision stay here. Skip this if any field could identify
        someone.
      </p>
      {context.kind === "followup" && (
        <p>
          {context.facts.length} comparisons selected (up to 14).{" "}
          {context.omittedPeriods > 0 && (
            <>{context.omittedPeriods} time periods omitted. </>
          )}
          For names or dates, include them above or use a group ID.
        </p>
      )}
      <details>
        <summary>Exact context for this request</summary>
        <pre>{JSON.stringify(context, null, 2)}</pre>
      </details>
      {!access.analysisEnabled ? (
        <p>Local preview only. Sending to AI is disabled.</p>
      ) : access.exhausted ? (
        <p>{errors.exhausted}</p>
      ) : (
        <>
          <p>
            AI Investment Lab sends this context to OpenAI for token counting
            and a response. One shared request per minute. Cancelling cannot
            recall data already sent.
          </p>
          <label>
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(e) => check(e.target.checked)}
            />
            I agree to share this preview with OpenAI once.
          </label>
          <button type="button" disabled={busy || !consent} onClick={submit}>
            {busy
              ? "Waiting for AI…"
              : context.kind === "setup"
                ? "Request AI suggestions"
                : "Send follow-up to AI"}
          </button>
          {busy && (
            <button
              type="button"
              onClick={() => {
                stop();
                setBusy(false);
                message("Cancelled. Review the preview again to retry.");
              }}
            >
              Cancel request
            </button>
          )}
          {status && <p role="alert">{status}</p>}
        </>
      )}
    </div>
  );
}
function provenance(result: GuideResult) {
  return (
    <small>
      {result.model} · {result.usage.total_tokens.toLocaleString("en-US")}{" "}
      tokens · {(result.elapsed_ms / 1000).toFixed(1)} s · Check the sources
      before relying on this.
    </small>
  );
}
const insufficient =
  "The shared evidence is insufficient to answer this question.";
export function ColumnAdvice({
  data,
  access,
  apply,
}: {
  data: Dataset;
  access: GuideAccess;
  apply: (patch: Partial<Mapping>) => void;
}) {
  const [open, toggle] = useState(false),
    [result, set] = useState<GuideResult>();
  const context = profileContext(data);
  return (
    <div className={css.advice}>
      <button
        type="button"
        className={css.link}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open
          ? "Close column advice"
          : result
            ? "Review AI suggestions"
            : access.analysisEnabled
              ? "Get a second opinion on columns"
              : "Preview AI column advice"}
      </button>
      {open &&
        (!result ? (
          <Confirm context={context} access={access} accept={set} />
        ) : (
          <div role="status" className={css.preview}>
            <p>
              {result.answer ||
                "There is too little information in these column profiles to suggest a mapping."}
            </p>
            {!!result.suggestions.length && (
              <>
                <p>
                  Review each proposal. You still choose the baseline and
                  classify outcomes.
                </p>
                <ul>
                  {result.suggestions.map((x) => (
                    <li key={x.column}>
                      {data.columns[Number(x.column.slice(1))].name} → {x.role}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    apply(
                      Object.fromEntries(
                        result.suggestions.map((s) => [
                          s.role,
                          Number(s.column.slice(1)),
                        ]),
                      ),
                    );
                    toggle(false);
                  }}
                >
                  Use suggested columns
                </button>
              </>
            )}
            <p>
              Columns used ·{" "}
              {result.citations
                .map((id) => data.columns[Number(id.slice(1))].name)
                .join(", ") || "None"}
            </p>
            {provenance(result)}
          </div>
        ))}
    </div>
  );
}

function Exchange({
  turn,
  study,
  inspect,
}: {
  turn: Turn;
  study: GuideStudy;
  inspect: (p: Pair) => void;
}) {
  const all = pairs(study);
  const refs = turn.ids
    .map((id) => all.find((g) => g.id === id))
    .filter((p): p is Pair => !!p);
  return (
    <article className={css.exchange}>
      <p className={css.question}>{turn.question}</p>
      <small>{turn.answer ? "AI response" : "Calculated in this tab"}</small>
      <p>{turn.text}</p>
      {refs.length === 1 ? (
        <button
          type="button"
          className={css.link}
          onClick={() => inspect(refs[0])}
        >
          Inspect {refs[0].label} evidence
        </button>
      ) : refs.length > 1 ? (
        <details>
          <summary>Inspect {refs.length} sources</summary>
          {refs.map((g) => (
            <button
              type="button"
              className={css.link}
              key={g.id}
              onClick={() => inspect(g)}
            >
              {factId(g)} · {labelFor(study, g)}
            </button>
          ))}
        </details>
      ) : null}
      {turn.answer && provenance(turn.answer)}
    </article>
  );
}
export function FollowUp({
  study,
  groups,
  inspect,
  chat,
}: {
  study: GuideStudy;
  groups: Pair[];
  inspect: (p: Pair) => void;
  chat: ChatProps;
}) {
  const { thread, update, analysis } = chat;
  const { text, turns, view } = thread;
  const [preview, show] = useState(false),
    [sharing, share] = useState(privateDefaults);
  const previous = turns.at(-1);
  const promptPreview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (preview) promptPreview.current?.scrollIntoView({ block: "nearest" });
  }, [preview]);
  const last = previous?.view === view ? previous : undefined;
  const context = preview
    ? questionContext(study, groups, text, sharing, last, analysis?.analysis)
    : null;
  const heading = useRef<HTMLDivElement>(null);
  const finish = (turn: Turn) => {
    update({ turns: [...turns.slice(-5), turn], text: "", view });
    show(false);
    share(privateDefaults);
    requestAnimationFrame(() => heading.current?.focus());
  };
  function local(q: string) {
    const question = q.trim();
    if (!question) return;
    finish({ question, ...localReply(study, groups, question, last), view });
  }
  function reset() {
    update({ turns: [], text: "", view });
    share(privateDefaults);
    show(false);
  }
  return (
    <section
      id="pilot-chat"
      aria-label="Questions about this review"
      className={css.chat}
    >
      <h2>Ask about this data</h2>
      <p>
        Ask locally about quality, coverage, dates or staff time.{" "}
        {chat.analysisEnabled
          ? "AI follow-ups need separate permission."
          : "You can preview AI inputs here."}{" "}
        This tab keeps six exchanges. The brief excludes chat.
      </p>
      {turns.length > 1 && (
        <details>
          <summary>Earlier questions ({turns.length - 1})</summary>
          {turns.slice(0, -1).map((t, i) => (
            <Exchange key={i} turn={t} study={study} inspect={inspect} />
          ))}
        </details>
      )}
      {previous && !last && (
        <small>
          Earlier grouping · Choose a group from the current view for your next
          question.
        </small>
      )}
      <div ref={heading} tabIndex={-1} role="status">
        {previous && (
          <Exchange turn={previous} study={study} inspect={inspect} />
        )}
      </div>
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (chat.analysisEnabled && !chat.exhausted) {
            show(true);
            promptPreview.current?.scrollIntoView({ block: "nearest" });
          } else local(text);
        }}
      >
        <label htmlFor="pilot-follow-up">
          {previous ? "Ask a follow-up" : "Question about these measures"}
        </label>
        <div className={css.compose}>
          <input
            id="pilot-follow-up"
            aria-label="Question about these measures"
            placeholder={
              last?.ids.length === 1
                ? "What about its coverage?"
                : "Which group declined most?"
            }
            value={text}
            maxLength={400}
            onChange={(e) => {
              update({ ...thread, text: e.target.value });
              show(false);
              share(privateDefaults);
            }}
          />
          <button className="primary" type="submit" disabled={!text.trim()}>
            {chat.analysisEnabled && !chat.exhausted ? "Review for AI" : "Ask"}
          </button>
        </div>
        <div className={css.actions}>
          {chat.analysisEnabled && !chat.exhausted ? (
            <button
              type="button"
              className={css.link}
              disabled={!text.trim()}
              onClick={() => local(text)}
            >
              Ask locally
            </button>
          ) : (
            <small>Ask runs locally</small>
          )}
          {(!chat.analysisEnabled || preview) && (
            <button
              type="button"
              aria-expanded={preview}
              className={css.link}
              disabled={!text.trim()}
              onClick={() => {
                show(!preview);
                share(privateDefaults);
              }}
            >
              {preview ? "Close AI preview" : "Preview AI follow-up"}
            </button>
          )}
          {turns.length > 0 && (
            <button type="button" className={css.link} onClick={reset}>
              Clear chat
            </button>
          )}
        </div>
      </form>
      {context && (
        <div ref={promptPreview} className={css.preview}>
          <strong>Choose optional context</strong>
          {(
            [
              [
                "previous",
                last
                  ? "Last question and answer, including any names, dates or times in them"
                  : "Earlier AI analysis",
              ],
              ["purpose", "Decision requested and definition of success"],
              ["labels", "Group names and dates"],
              ["time", "Staff minutes per eligible case"],
            ] as const
          ).map(([key, label]) =>
            key === "previous" && !last && !analysis ? null : (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={sharing[key]}
                  onChange={(e) =>
                    share({ ...sharing, [key]: e.target.checked })
                  }
                />
                {label}
              </label>
            ),
          )}
          <Confirm
            key={JSON.stringify(context)}
            context={context}
            access={chat}
            accept={(result) =>
              finish({
                question: text.trim(),
                text: result.answer || insufficient,
                answer: result,
                ids: pairs(study)
                  .filter((g) => result.citations.includes(factId(g)))
                  .map((g) => g.id),
                view,
              })
            }
          />
        </div>
      )}
      <div className={css.hints}>
        <small>Try a local question</small>
        {suggestedQuestions.map((q, i) =>
          i === 2 && !study.timeline.length ? null : (
            <button
              type="button"
              key={q}
              className={css.link}
              onClick={() => local(q)}
            >
              {q}
            </button>
          ),
        )}
      </div>
    </section>
  );
}
