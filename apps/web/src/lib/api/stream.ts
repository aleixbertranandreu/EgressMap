import { fetchApiJson, getApiBaseUrl, getStoredAccessToken } from "@/lib/api/client";
import type { EtlStreamEvent } from "@/lib/types";

export interface RunAccepted {
  runId: string;
  status: string;
}

/** Queue a run. A fresh idempotency key per user action; retries of one action reuse it. */
export function startEtlRun(source: "ripestat" | "gleif"): Promise<RunAccepted> {
  return fetchApiJson<RunAccepted>(`/etl/${source}/run`, {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
}

export function startDomainScan(url: string): Promise<RunAccepted> {
  return fetchApiJson<RunAccepted>("/analytics/scan", {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ url }),
  });
}

/**
 * Follow a run's Server-Sent Events. `EventSource` cannot send the Authorization header the
 * endpoint requires, so the stream is read with `fetch`. Resolves when the run finishes.
 */
export async function followRun(
  runId: string,
  onEvent: (event: EtlStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const token = getStoredAccessToken();
  const res = await fetch(`${getApiBaseUrl()}/etl/runs/${encodeURIComponent(runId)}/stream`, {
    headers: {
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`Stream unavailable (${res.status})`);

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const data = frame
        .split("\n")
        .find((line) => line.startsWith("data:"))
        ?.slice(5)
        .trim();
      if (data) {
        const event = JSON.parse(data) as EtlStreamEvent;
        onEvent(event);
        if (event.finished) return;
      }
      boundary = buffer.indexOf("\n\n");
    }
  }
}
