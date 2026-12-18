import { useLayoutEffect, useRef, useState } from "react";
import type { Dataset, AdaptiveReview } from "@/lib/domain/adaptive";
import { activeFields, models, labelsFor } from "@/lib/domain/business-value";
import { scenarioLabels } from "@/lib/domain/decision";
import {
  checkSize,
  previewRecipe,
  roleLabels,
  serializeRecipe,
  type RecipePreview,
  type RecipeScenario,
} from "@/lib/domain/pilot-recipe";
import s from "./pilot-recipe.module.css";

export function RecipeDownload({
  study,
  fields,
  valueDraft,
}: { study: AdaptiveReview } & RecipeScenario) {
  const [error, report] = useState("");
  function save() {
    try {
      const json = serializeRecipe(study, fields, valueDraft);
      const link = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([json], { type: "application/json" }),
      );
      try {
        link.href = url;
        link.download = "pilot-recipe.json";
        link.click();
        report("");
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      report(
        e instanceof Error
          ? e.message
          : "Download failed. Your setup is still in this tab.",
      );
    }
  }
  return (
    <details className={s.recipe}>
      <summary>Analysis recipe</summary>
      <p>
        Reuse this setup with another CSV. The JSON includes column names and
        types, process and outcome labels, initiative text, targets and active
        scenario assumptions. Keep it private. Rows, chat, decisions and AI
        results are excluded.
      </p>
      <button type="button" onClick={save}>
        Download recipe
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}

function Preview({ data, recipe }: { data: Dataset; recipe: RecipePreview }) {
  const { initiative, criteria, mapping, changes, scenario } = recipe;
  const model = scenario.valueDraft.kind;
  const labels = model === "time" ? scenarioLabels : labelsFor(model);
  const inputs =
    model === "time" ? scenario.fields : activeFields(scenario.valueDraft);
  return (
    <div className={s.preview}>
      <h3>Review the proposed setup</h3>
      <p>
        <strong>{initiative.title}</strong> · {initiative.proposal}
      </p>
      <p>Success means {initiative.success}</p>
      <p>
        Baseline <strong>{mapping.baseline}</strong> → pilot{" "}
        <strong>{mapping.candidate}</strong> ·{" "}
        {mapping.mode === "records" ? "Individual cases" : "Group totals"} ·{" "}
        {data.columns[mapping.group]?.name ?? "Overall only"}
      </p>
      <p>
        Minimum success {criteria.floor}% · Minimum coverage {criteria.coverage}
        % · Maximum decline {criteria.decline} points
      </p>
      <p>
        Value model ·{" "}
        {model === "time" ? "Staff time and capacity" : models[model].label}
      </p>
      {changes.length ? (
        <ul className={s.changes}>
          {changes.map((v) => (
            <li key={v}>{v}</li>
          ))}
        </ul>
      ) : (
        <p>
          Column names, types and mapped labels match. Check that their meaning
          is the same.
        </p>
      )}
      <details>
        <summary>Mapping and assumptions</summary>
        <dl>
          {Object.entries(roleLabels).map(([key, label]) => {
            const column =
              data.columns[mapping[key as keyof typeof roleLabels]];
            return column ? (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{column.name}</dd>
              </div>
            ) : null;
          })}
          {mapping.mode === "records" && (
            <>
              <div>
                <dt>Success</dt>
                <dd>{mapping.successes.join(", ") || "None"}</dd>
              </div>
              <div>
                <dt>Failure</dt>
                <dd>{mapping.failures.join(", ") || "None"}</dd>
              </div>
              <div>
                <dt>Unresolved</dt>
                <dd>{[...mapping.unresolved, "Blanks"].join(", ")}</dd>
              </div>
            </>
          )}
          {Object.entries(labels).map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                {(inputs as Record<string, string>)[key].trim() || "Unknown"}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

export function RecipeImport({
  data,
  apply,
}: {
  data: Dataset;
  apply: (recipe: RecipePreview) => void;
}) {
  const [preview, set] = useState<RecipePreview>();
  const [status, message] = useState("");
  const [error, report] = useState("");
  const read = useRef(0);
  useLayoutEffect(
    () => () => {
      read.current++;
    },
    [],
  );
  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    const id = ++read.current;
    set(undefined);
    report("");
    message("Checking the recipe against this CSV…");
    try {
      checkSize(file.size);
      const bytes = await file.arrayBuffer();
      if (read.current !== id) return;
      const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      set(previewRecipe(json, data));
      message("");
    } catch (e) {
      if (read.current !== id) return;
      report(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Could not read the recipe. Choose a UTF-8 JSON file.",
      );
      message("");
    }
  }
  return (
    <details className={s.recipe}>
      <summary>Reuse an analysis recipe</summary>
      <p>
        Choose a recipe from a previous review to compare columns and preview
        settings. Your current entries stay in place until you apply it.
      </p>
      <label>
        Analysis recipe JSON
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => void choose(e.currentTarget)}
        />
      </label>
      <div role="status">{status}</div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <Preview data={data} recipe={preview} />
          <p>
            Applying replaces the setup below and loads these assumptions for
            your review. Check the case mix and confirm the mapping again.
          </p>
          <div className={s.controls}>
            <button
              type="button"
              onClick={() => {
                apply(preview);
                set(undefined);
                message(
                  "Recipe applied. Review the settings below and choose the case mix for this file.",
                );
              }}
            >
              Apply recipe
            </button>
            <button
              type="button"
              onClick={() => {
                set(undefined);
                message("Preview dismissed. Your entries are unchanged.");
              }}
            >
              Dismiss preview
            </button>
          </div>
        </>
      )}
    </details>
  );
}
