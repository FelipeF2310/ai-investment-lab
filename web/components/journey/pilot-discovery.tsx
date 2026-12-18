import { useState } from "react";
import type { AdaptiveReview, Pair } from "@/lib/domain/adaptive";
import { discover, type Finding } from "@/lib/domain/pilot-discovery";
import s from "./pilot-discovery.module.css";

type Source = { pair: Pair; label: string };

function Pattern({
  finding,
  sources,
  inspect,
}: {
  finding: Finding;
  sources: Source[];
  inspect: (p: Pair) => void;
}) {
  const [index, select] = useState(0);
  return (
    <details>
      <summary>{finding.title}</summary>
      <p>{finding.detail}</p>
      <div className={s.sources}>
        {sources.length > 1 ? (
          <label>
            Source group
            <select
              value={index}
              onChange={(e) => select(Number(e.target.value))}
            >
              {sources.map(({ label, pair }, i) => (
                <option key={pair.id} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span>{sources[0].label}</span>
        )}
        <button type="button" onClick={() => inspect(sources[index].pair)}>
          Inspect rows
        </button>
      </div>
    </details>
  );
}

export function PilotDiscovery({
  study,
  inspect,
}: {
  study: AdaptiveReview;
  inspect: (p: Pair) => void;
}) {
  const findings = discover(study);
  if (!findings.length) return null;
  const sources = new Map<string, Source>();
  function add(groups: Pair[], prefix: string) {
    for (const pair of groups)
      sources.set(pair.id, { pair, label: prefix + pair.label });
  }
  add([study.overall], "");
  add(study.primary.groups, "Primary · ");
  for (const alt of study.alternatives)
    add(
      alt.groups,
      "Exploratory · " + study.data.columns[alt.column].name + " · ",
    );
  add(study.timeline, "Date · ");
  return (
    <section className={s.patterns} aria-label="Patterns to check">
      <h3>Patterns to check</h3>
      {findings.map((finding) => (
        <Pattern
          key={study.input_sha256 + finding.id}
          finding={finding}
          sources={finding.sources.map((id) => sources.get(id)!)}
          inspect={inspect}
        />
      ))}
    </section>
  );
}
