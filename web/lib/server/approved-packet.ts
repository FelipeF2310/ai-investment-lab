import { createHash } from "node:crypto";
import regression from "../../../data/demo/quality-regression.json" with { type: "json" };
import supported from "../../../data/demo/supported-pilot.json" with { type: "json" };
import missing from "../../../data/demo/missing-evidence.json" with { type: "json" };
import { APPROVED_CASES, type ApprovedCaseId } from "../domain/cases";
import type { Packet } from "../domain";
import policySource from "../../../config/demo-policy-v1.json" with { type: "json" };
import {
  computeHumanWork,
  computeQuality,
  runPolicyChecks,
  validatePacket,
} from "../domain";
import { validatePacketSchema } from "./schema-boundary";

export const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Fixed, source-only allowlist. Never derive a path from a caller's identifier.
const packets: Record<ApprovedCaseId, Packet> = {
  "quality-regression": regression,
  "supported-pilot": supported,
  "missing-evidence": missing,
};

// This module deliberately has no authored-review or evaluation import.
export function loadApprovedPacket(id: string, version: string) {
  const entry = APPROVED_CASES.find((entry) => entry.id === id);
  if (!entry) return null;
  const packetSource = packets[entry.id];
  if (version !== packetSource.packet_version) return null;
  return validateReviewInput(packetSource);
}

// Internal offline seam. Trusted calculations and policy are always rebuilt.
export function validateReviewInput(value: unknown) {
  if (!validatePacketSchema(value).valid)
    throw new Error("Invalid evidence packet.");
  const packet = structuredClone(value) as Packet;
  const policy = structuredClone(policySource);
  if (!validatePacketSchema(packet).valid || !validatePacket(packet).valid)
    throw new Error("Approved evidence failed validation.");
  return {
    packet,
    policy,
    evidenceDigest: digest({ packet, policy }),
    quality: computeQuality(packet),
    work: computeHumanWork(packet),
    checks: runPolicyChecks(packet, policy),
  };
}
export type ApprovedPacket = ReturnType<typeof validateReviewInput>;
