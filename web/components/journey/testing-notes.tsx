// These are historical checks on named synthetic cases, never the current run.
const release =
  "https://github.com/FelipeF2310/ai-investment-lab/blob/0f988349e1a973c4a49b8841516fb1f0da1830b2";
const notes = release + "/tasks/THURSDAY_DELIVERY_2026_12_03.md";

export function TestingNotes({ visitorReviews }: { visitorReviews: boolean }) {
  return (
    <details className="journey-method journey-tests">
      <summary>How we tested it</summary>
      <div className="journey-tests-body">
        <p>
          {visitorReviews
            ? "Search runs on this device. Ask the evidence sends your question and case passages to OpenAI. Live review uses the full original example. For your own pilot, optional AI analysis uses outcome counts and your case mix selection. Column advice and Chat send only the details you preview and approve. All AI requests share the site’s allowance."
            : "Explore three prewritten examples or check your own pilot CSV. Search and CSV calculations run on this device. The hosted examples below are from earlier runs."}
        </p>
        <section>
          <h3>Software checks</h3>
          <p>
            We check whether known questions retrieve the expected passages. For
            example, a question about complex cases should find both the
            baseline and pilot rows. We also test unrelated searches and the
            keyword fallback when the{" "}
            <a
              href="https://huggingface.co/minishlab/potion-base-8M"
              target="_blank"
              rel="noopener noreferrer"
            >
              search model
            </a>{" "}
            can’t load.
          </p>
          <p>
            Code rejects unknown citations and actions outside the demo policy.
            A full review can request one correction. A question gets one
            attempt. If the request times out, late results can’t replace your
            work.
          </p>
        </section>
        <section>
          <h3>What the model did</h3>
          <p>
            In a Quality regression review, GPT-6.2 Sol cited two rows on both
            sides. They helped calculate the overall gain but showed complex
            quality falling from 92% to 80%. The app flags this overlap for you
            to inspect.
          </p>
          <p>
            That review took 18.2 seconds and used 5,930 tokens at an estimated
            cost of $0.023. In a separate question about revenue, the model
            returned insufficient evidence. The case only models staff capacity.
          </p>
          <a
            href={notes + "#hosted-visitor-check-december-17-2026"}
            target="_blank"
            rel="noopener noreferrer"
          >
            Inspect the review and question results ↗
          </a>
          <p>
            In a separate synthetic pilot CSV, the model flagged a 16-point
            decline for complex cases despite a 0.2-point overall gain. We
            checked all four cited rows against the CSV.
          </p>
          <a
            href={notes + "#hosted-pilot-analysis"}
            target="_blank"
            rel="noopener noreferrer"
          >
            Inspect the CSV analysis results ↗
          </a>
        </section>
        <section>
          <h3>A failure we fixed</h3>
          <p>
            Two questions failed before reaching the model. Compression changed
            the version tag on the spending record, so the server blocked the
            update. We now read the original version and test that stale writes
            still fail.
          </p>
          <a
            href={notes + "#hosted-answer-recovery-december-17-2026"}
            target="_blank"
            rel="noopener noreferrer"
          >
            See the failure and recovery check ↗
          </a>
        </section>
        <section>
          <h3>What remains open</h3>
          <p>
            A working citation only tells you that the passage exists. A
            reviewer still needs to check its meaning. These examples don’t
            measure general accuracy. A separate document test included a
            timeout. Structured walkthroughs with human reviewers remain
            pending.
          </p>
          <a
            href={release + "/docs/06_demo_and_interview.md"}
            target="_blank"
            rel="noopener noreferrer"
          >
            Felipe Furtado · Explore the project on GitHub ↗
          </a>
        </section>
      </div>
    </details>
  );
}
