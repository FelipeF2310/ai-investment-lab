"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="shell">
      <h1>Unable to open this review</h1>
      <p>
        The evidence could not be loaded or validated. No replacement review has
        been substituted.
      </p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
