"use client";
import { useEffect, useRef, useState } from "react";
import { APPROVED_CASES } from "@/lib/domain/cases";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import { Workspace } from "./workspace";
import { JourneyIcon } from "../journey/journey-graphics";
import { PilotWorkspace } from "../journey/pilot-workspace";

export function CaseNavigator({
  workspaces,
  initialPacketId,
  presentation,
  connected = false,
  documentSearch = false,
  publicDemo = false,
}: {
  connected?: boolean;
  documentSearch?: boolean;
  publicDemo?: boolean;
  workspaces: ReviewWorkspace[];
  initialPacketId: string;
  presentation?: "decision-brief" | "evidence-workspace";
}) {
  const [selected, setSelected] = useState(initialPacketId);
  const [local, setLocal] = useState(false);
  const [hasLocalWork, setHasLocalWork] = useState(false);
  const selector = useRef<HTMLSelectElement>(null);
  const previousSelection = useRef<string | null>(selected);
  const previousInitial = useRef(initialPacketId);

  useEffect(() => {
    if (previousInitial.current === initialPacketId) return;
    previousInitial.current = initialPacketId;
    setLocal(false);
    setSelected(initialPacketId);
  }, [initialPacketId]);

  useEffect(() => {
    const onHistory = (event: PopStateEvent) => {
      setLocal(connected && event.state?.ailPilot === true);
      const query = new URL(window.location.href).searchParams;
      const id = query.get("packet") ?? "quality-regression";
      const version = query.get("packet_version");
      if (
        workspaces.some(
          ({ packet }) =>
            packet.packet_id === id &&
            (version === null || packet.packet_version === version),
        )
      )
        setSelected(id);
    };
    window.addEventListener("popstate", onHistory);
    return () => window.removeEventListener("popstate", onHistory);
  }, [connected, workspaces]);

  useEffect(() => {
    const visible = local ? null : selected;
    if (previousSelection.current === visible) return;
    previousSelection.current = visible;
    if (local) return;
    // The previous page can be much longer. Reset after native scroll restoration.
    selector.current?.focus({ preventScroll: connected });
    if (!connected) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => cancelAnimationFrame(frame);
  }, [connected, local, selected]);

  const choose = (id: string) => {
    if (id === selected) return;
    const target = workspaces.find(({ packet }) => packet.packet_id === id);
    if (!target) return;
    const url = new URL(window.location.href);
    url.searchParams.set("packet", id);
    url.searchParams.set("packet_version", target.packet.packet_version);
    window.history.pushState(null, "", url);
    setSelected(id);
  };

  function openPilot() {
    // Back returns to this example. Never put the visitor's inputs in history.
    // A reload can retain the current entry after clearing the in-memory view.
    if (window.history.state?.ailPilot !== true)
      window.history.pushState({ ailPilot: true }, "");
    setLocal(true);
  }

  function returnToCases() {
    if (window.history.state?.ailPilot === true) window.history.back();
    else setLocal(false);
  }

  const navigation = (
    <nav className="case-navigation" aria-label="Example navigation">
      <div>
        <label htmlFor="example-case">Example case</label>
        <select
          id="example-case"
          ref={selector}
          value={selected}
          onChange={(event) => choose(event.target.value)}
          aria-describedby="case-navigation-help"
        >
          {APPROVED_CASES.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {connected && (
        <button className="pilot-entry" type="button" onClick={openPilot}>
          <JourneyIcon name={hasLocalWork ? "resume" : "upload"} />{" "}
          {hasLocalWork ? "Resume local review" : "Use your own CSV"}
        </button>
      )}
      {presentation || connected ? (
        <details className="design-draft-help">
          <summary>How to keep your work</summary>
          <p id="case-navigation-help">
            Switching cases keeps your work in this tab. In Decision brief, use
            “Save local draft” for a prewritten example and “Restore stored
            draft” after reloading.{" "}
            {publicDemo &&
              workspaces.some((data) => !!data.liveBinding) &&
              "Export live decisions before leaving the current run. "}
            {connected &&
              "CSV drafts stay in memory only. Export your decision before reloading or closing the tab."}
          </p>
        </details>
      ) : (
        <p id="case-navigation-help" className="fine">
          Switching keeps each case’s unsaved form and review history in this
          tab and cancels its pending live request. Save a local draft before
          reloading or closing; unsaved work is not automatically stored.
        </p>
      )}
    </nav>
  );

  return (
    <>
      {connected && (
        <PilotWorkspace
          active={local}
          analysisEnabled={
            publicDemo && workspaces.some((data) => !!data.liveBinding)
          }
          onBack={returnToCases}
          onDirtyChange={setHasLocalWork}
        />
      )}
      {workspaces.map((data) => (
        <Workspace
          key={data.packet.packet_id}
          data={data}
          active={!local && data.packet.packet_id === selected}
          caseNavigation={navigation}
          presentation={presentation}
          connected={connected}
          documentSearch={documentSearch}
          publicDemo={publicDemo}
        />
      ))}
    </>
  );
}
