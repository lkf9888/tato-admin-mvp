import "server-only";

import type { MemoryError } from "@/lib/memory-server";

/** The HTTP status each refusal answers with. */
export function memoryStatus(error: MemoryError | "NOT_ENABLED" | "OWNER_WORDS_REQUIRED" | "NAME_TAKEN" | string) {
  if (error === "NOT_FOUND") return 404;
  if (error === "VERSION_CONFLICT" || error === "NOT_ENABLED" || error === "NAME_TAKEN") return 409;
  if (error === "OWNER_WORDS_REQUIRED") return 403;
  return 400;
}
