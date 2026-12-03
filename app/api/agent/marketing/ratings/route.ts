import { corsPreflight, withCors } from "@/lib/agent-cors";
import { gateMarketing, marketingMethodNotAllowed } from "@/lib/agent-marketing-gate";

export const runtime = "nodejs";

/** Placeholder: Turo's CSV carries no ratings, and none are collected yet. */
export async function GET(request: Request) {
  const gate = await gateMarketing(request);
  if (!gate.ok) return gate.response;
  return withCors({
    as_of: new Date().toISOString(),
    available: false,
    rating: null,
    reviews: null,
    items: [],
    note: "Ratings are not collected yet.",
  });
}

export function OPTIONS() {
  return corsPreflight();
}

export const HEAD = marketingMethodNotAllowed;
export const POST = marketingMethodNotAllowed;
export const PUT = marketingMethodNotAllowed;
export const PATCH = marketingMethodNotAllowed;
export const DELETE = marketingMethodNotAllowed;
