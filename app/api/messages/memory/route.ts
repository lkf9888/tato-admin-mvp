import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { memoryStatus } from "@/lib/memory-http";
import { memoryFieldsSchema, toFields } from "@/lib/memory-input";
import { listMemoryItems, loadVehicleFacts, toItem } from "@/lib/memory-items";
import { createMemory, libraryReader, updateMemory, withLibraryLock } from "@/lib/memory-server";

export const runtime = "nodejs";

/** The memory page's own API. Under /api/messages, so the same section
 *  check as the messages page decides who may read or change it. */
export async function GET(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if ((await libraryReader(context.workspace.id)) !== "memory") return NextResponse.json({ error: "NOT_ENABLED" }, { status: 409 });
  const listing = z.enum(["active", "pending", "trash"]).safeParse(new URL(request.url).searchParams.get("list") ?? "active");
  if (!listing.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  return NextResponse.json(
    { items: await listMemoryItems(context.workspace.id, listing.data) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

const saveSchema = z.object({
  /** Absent: a new entry. */
  id: z.string().trim().min(1).nullish(),
  /** The version on screen; required to change an entry. */
  expectedVersion: z.number().int().positive().nullish(),
  fields: memoryFieldsSchema,
});

export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (parsed.data.id && !parsed.data.expectedVersion)) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }
  const workspaceId = context.workspace.id;
  const actor = { name: context.user.name, source: "owner" as const };
  const { id, expectedVersion } = parsed.data;
  const fields = toFields(parsed.data.fields);
  const saved = await withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader !== "memory") return { ok: false as const, error: "NOT_ENABLED" as const };
    return id
      ? updateMemory(tx, workspaceId, id, fields, actor, { expectedVersion: expectedVersion! })
      : createMemory(tx, workspaceId, fields, actor);
  });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: memoryStatus(saved.error) });
  return NextResponse.json({ item: toItem(saved.memory, await loadVehicleFacts(workspaceId)) });
}
