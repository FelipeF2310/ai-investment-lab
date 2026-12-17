import { resolve } from "node:path";
import { digest } from "../lib/server/approved-packet";
import { withAbort } from "../lib/server/live-execution";
import {
  openAIProvider,
  ProviderFault,
  unknownUsage,
  type ReviewProvider,
} from "../lib/server/live-provider";
import {
  buildCountedRequest,
  countProviderInput,
  CountProviderFault,
  type PreparedRequest,
  type ProviderInputCount,
} from "../lib/server/provider-readiness";
import {
  CampaignLedger,
  CampaignRefusal,
  writeExclusive,
} from "./campaign-ledger";
import { providerDiagnostic } from "../lib/server/provider-diagnostics";

// Shared by canonical and document execution. Every actual transport dispatch
// follows a persisted reservation; corrections require their own exact count.
export function createCampaignProvider(options: {
  ledger: CampaignLedger;
  trialId: string;
  directory: string;
  controlledProvider?: ReviewProvider;
  controlledCounter?: (
    prepared: PreparedRequest,
    signal: AbortSignal,
  ) => Promise<ProviderInputCount>;
  onPrepared?: (prepared: PreparedRequest, attempt: number) => Promise<void>;
}) {
  if (!!options.controlledProvider !== !!options.controlledCounter)
    throw new Error("Controlled execution requires both transports.");
  const { ledger, trialId, directory } = options;
  const campaign = ledger.config;
  const pending = new Set<Promise<unknown>>();
  const dispatchIds: string[] = [];
  let call = 0;
  const provider: ReviewProvider = (input) => {
    const task = (async () => {
      if (input.signal.aborted) throw new ProviderFault("cancelled");
      const prepared = buildCountedRequest(input);
      const payload = prepared.payload;
      await options.onPrepared?.(prepared, call + 1);
      const attempt = ++call;
      let reservation;
      let countDispatchId: string | null = null;
      try {
        const counting = await ledger.reserveCount(trialId, attempt, payload);
        countDispatchId = counting.dispatch_id;
        dispatchIds.push(counting.dispatch_id);
        try {
          // The extended offline review never extends count freshness.
          const countSignal =
            input.config.timeoutMs > campaign.timeout_ms
              ? AbortSignal.any([
                  input.signal,
                  AbortSignal.timeout(campaign.timeout_ms),
                ])
              : input.signal;
          const count = await withAbort(countSignal, () =>
            options.controlledCounter
              ? options.controlledCounter(prepared, countSignal)
              : countProviderInput(prepared, {
                  apiKey: input.config.apiKey,
                  signal: countSignal,
                }),
          );
          await ledger.observeCount(counting, count);
        } catch (error) {
          await ledger.observeCount(
            counting,
            null,
            error instanceof CountProviderFault
              ? error.diagnostic
              : input.signal.aborted &&
                  error instanceof ProviderFault &&
                  error.code === "cancelled"
                ? providerDiagnostic("cancelled")
                : null,
          );
          throw error;
        }
        if (input.signal.aborted) throw new ProviderFault("cancelled");
        reservation = await ledger.reserve(
          trialId,
          attempt,
          payload,
          counting.dispatch_id,
        );
      } catch (error) {
        await writeExclusive(
          resolve(directory, `${trialId}.blocked-${call}.json`),
          {
            trial_id: trialId,
            attempt: call,
            generation_dispatched: false,
            count_request_reserved: countDispatchId !== null,
            count_dispatch_id: countDispatchId,
            reason:
              error instanceof CampaignRefusal ||
              error instanceof CountProviderFault ||
              error instanceof ProviderFault
                ? error.code
                : "ledger_failure",
            count_or_generation_blocked: true,
            payload_digest: digest(payload),
          },
        );
        throw new ProviderFault("provider_error");
      }
      dispatchIds.push(reservation.dispatch_id);
      try {
        const output = await withAbort(input.signal, () =>
          (
            options.controlledProvider ??
            openAIProvider(fetch, prepared.payload)
          )(input),
        );
        await ledger.observe(reservation, {
          outcome: "completed",
          usage: output.usage,
          error_code: null,
          output,
        });
        const accounting = await ledger.summary();
        if (
          accounting.accounting_violation_dispatch_ids.length ||
          accounting.dispatch_blocker_ids.length ||
          output.model !== campaign.model
        )
          throw new ProviderFault("provider_error", output);
        return output;
      } catch (error) {
        const observation =
          error instanceof ProviderFault ? error.observation : undefined;
        // Never copy arbitrary exception text: transport errors may contain credentials.
        try {
          await ledger.observe(reservation, {
            outcome: "failed",
            usage: observation?.usage ?? unknownUsage(),
            error_code:
              error instanceof ProviderFault ? error.code : "provider_error",
            diagnostic:
              error instanceof ProviderFault ? error.diagnostic : null,
            output: observation
              ? {
                  raw: observation.raw ?? null,
                  model: observation.model ?? null,
                  responseId: observation.responseId ?? null,
                  usage: observation.usage ?? unknownUsage(),
                }
              : null,
          });
        } catch (writeError) {
          if ((writeError as NodeJS.ErrnoException).code !== "EEXIST")
            throw writeError;
        }
        throw error;
      }
    })();
    pending.add(task);
    void task.finally(() => pending.delete(task)).catch(() => {});
    return task;
  };
  return {
    provider,
    dispatchIds,
    settle: async () => {
      await Promise.allSettled([...pending]);
    },
  };
}
