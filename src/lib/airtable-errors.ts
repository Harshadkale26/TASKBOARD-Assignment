export type AirtableFailureKind = "transient" | "permanent";

export function classifyAirtableError(err: unknown): {
  kind: AirtableFailureKind;
  message: string;
  statusCode?: number;
} {
  const e = err as { statusCode?: number; message?: string; error?: string };
  const statusCode = e?.statusCode;
  const message =
    (typeof e?.message === "string" && e.message) ||
    (typeof e?.error === "string" && e.error) ||
    "Airtable request failed";

  if (statusCode === undefined || statusCode === 0) {
    return { kind: "transient", message, statusCode };
  }
  if (statusCode === 429 || statusCode >= 500) {
    return { kind: "transient", message, statusCode };
  }
  return { kind: "permanent", message, statusCode };
}

export function isTransientAirtableError(err: unknown): boolean {
  return classifyAirtableError(err).kind === "transient";
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withAirtableRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 4,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientAirtableError(err) || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = Math.min(1000 * 2 ** (attempt - 1), 8000);
      await sleep(delayMs);
    }
  }
  throw lastError;
}
