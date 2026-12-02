import { createHash } from "node:crypto";
import packetSource from "../../../data/demo/quality-regression.json" with { type: "json" };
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

// This module deliberately has no authored-review or evaluation import.
export function loadApprovedPacket(id: string, version: string) {
  if (id !== packetSource.packet_id || version !== packetSource.packet_version)
    return null;
  const packet = structuredClone(packetSource);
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
export type ApprovedPacket = NonNullable<ReturnType<typeof loadApprovedPacket>>;
