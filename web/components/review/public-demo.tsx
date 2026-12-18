"use client";
import { useEffect, useState } from "react";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import { CaseNavigator } from "./case-navigator";

// Static hosting has no server-side query parameters. Validate deep links
// before mounting draft state. CaseNavigator handles subsequent history.
export function PublicDemo({ workspaces }: { workspaces: ReviewWorkspace[] }) {
  const [initial, setInitial] = useState<string | null>();
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const id = params.get("packet") ?? "quality-regression";
    const version = params.get("packet_version");
    setInitial(
      params.getAll("packet").length <= 1 &&
        params.getAll("packet_version").length <= 1 &&
        workspaces.some(
          ({ packet }) =>
            packet.packet_id === id &&
            (version === null || packet.packet_version === version),
        )
        ? id
        : null,
    );
  }, [workspaces]);
  if (initial === undefined)
    return (
      <main className="shell">
        <h1>AI Investment Lab</h1>
        <p role="status">Opening the synthetic cases…</p>
        <p>
          If the cases don’t appear, check your connection and{" "}
          <a href="">reload this page</a>.
        </p>
        <noscript>Turn on JavaScript to use the interactive review.</noscript>
      </main>
    );
  if (initial === null)
    return (
      <main className="shell">
        <h1>Case unavailable</h1>
        <p>That case or version is not in this demonstration.</p>
        <a href="?packet=quality-regression">Open Quality regression</a>
      </main>
    );
  return (
    <CaseNavigator
      connected
      publicDemo
      initialPacketId={initial}
      workspaces={workspaces}
    />
  );
}
