import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { memoryStatus } from "@/lib/memory-http";
import { memoryFieldsSchema, toFields } from "@/lib/memory-input";
import { loadVehicleFacts, memoryHistory, toItem, usesOf } from "@/lib/memory-items";
import { confirmMemory, deleteMemory, libraryReader, restoreMemory, revertMemory, withLibraryLock } from "@/lib/memory-server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** One entry's versions, and what would stop if it were deleted. */
export async function GET(_request: Request, { params }: Params) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if ((await libraryReader(context.workspace.id)) !== "memory") return NextResponse.json({ error: "NOT_ENABLED" }, { status: 409 });
  const { id } = await params;
  const [history, uses] = await Promise.all([memoryHistory(context.workspace.id, id), usesOf(context.workspace.id, id)]);
  if (history.length === 0) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ history, uses }, { headers: { "Cache-Control": "no-store" } });
}

const actionSchema = z.discriminatedUnion("action", [
  // Corrected on the way in, or taken as proposed. The version is the one
  // the person read: an entry changed since is not the one they agreed to.
  z.object({ action: z.literal("confirm"), expectedVersion: z.number().int().positive(), targetVersion: z.number().int().positive().nullish(), fields: memoryFieldsSchema.nullish() }),
  z.object({ action: z.literal("delete"), expectedVersion: z.number().int().positive() }),
  z.object({ action: z.literal("restore"), expectedVersion: z.number().int().positive(), fields: memoryFieldsSchema.nullish() }),
  z.object({ action: z.literal("revert"), expectedVersion: z.number().int().positive(), version: z.number().int().positive() }),
]);

export async function POST(request: Request, { params }: Params) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const workspaceId = context.workspace.id;
  const actor = { name: context.user.name, source: "owner" as const };
  const body = parsed.data;
  const done = await withLibraryLock(workspaceId, async (tx, reader) => {
    if (reader !== "memory") return { ok: false as const, error: "NOT_ENABLED" as const };
    switch (body.action) {
      case "confirm":
        return confirmMemory(tx, workspaceId, id, actor, {
          expectedVersion: body.expectedVersion,
          corrected: body.fields ? toFields(body.fields) : null,
          targetVersion: body.targetVersion,
        });
      case "delete":
        return deleteMemory(tx, workspaceId, id, actor, { expectedVersion: body.expectedVersion });
      case "restore":
        return restoreMemory(tx, workspaceId, id, actor, {
          expectedVersion: body.expectedVersion,
          fields: body.fields ? toFields(body.fields) : null,
        });
      case "revert":
        return revertMemory(tx, workspaceId, id, body.version, actor, { expectedVersion: body.expectedVersion });
    }
  });
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: memoryStatus(done.error) });
  return NextResponse.json({ item: toItem(done.memory, await loadVehicleFacts(workspaceId)) });
}
