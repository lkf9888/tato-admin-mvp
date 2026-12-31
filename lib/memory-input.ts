import { z } from "zod";

import { LOCATION_ROLES, TRIP_STAGES } from "@/lib/message-knowledge";
import { MEMORY_AUDIENCES, MEMORY_KINDS, MEMORY_LIMITS, MEMORY_SCOPES, type MemoryFields } from "@/lib/memory";

/**
 * A memory as the page and the agent API send it. `scope` has no default:
 * who an entry is for is said, never assumed. The rest is checked again,
 * against the database, in lib/memory-server.ts.
 */
export const memoryFieldsSchema = z
  .object({
    scope: z.enum(MEMORY_SCOPES),
    groupId: z.string().trim().min(1).nullish(),
    vehicleIds: z.array(z.string().trim().min(1)).max(MEMORY_LIMITS.vehicles).nullish(),
    kind: z.enum(MEMORY_KINDS),
    title: z.string().trim().min(1).max(MEMORY_LIMITS.title),
    content: z.string().trim().min(1).max(MEMORY_LIMITS.content),
    triggers: z.array(z.string().max(MEMORY_LIMITS.triggerLength)).max(MEMORY_LIMITS.triggers).nullish(),
    stages: z.array(z.enum(TRIP_STAGES)).nullish(),
    locations: z.array(z.string().max(MEMORY_LIMITS.locationLength)).max(MEMORY_LIMITS.locations).nullish(),
    locationRole: z.enum(LOCATION_ROLES).nullish(),
    validFrom: z.string().trim().min(1).nullish(),
    validUntil: z.string().trim().min(1).nullish(),
    audience: z.enum(MEMORY_AUDIENCES).default("all"),
    aiEnabled: z.boolean().default(true),
    locked: z.boolean().default(false),
    overridesId: z.string().trim().min(1).nullish(),
    basis: z.string().max(MEMORY_LIMITS.basis).nullish(),
  })
  // A misspelt limit must not be dropped: the entry would apply too widely.
  .strict();

export type MemoryFieldsInput = z.infer<typeof memoryFieldsSchema>;

export function toFields(input: MemoryFieldsInput): MemoryFields {
  return {
    ...input,
    groupId: input.groupId ?? null,
    vehicleIds: input.vehicleIds ?? [],
    triggers: input.triggers ?? [],
    stages: input.stages ?? [],
    locations: input.locations ?? [],
    locationRole: input.locationRole ?? null,
    validFrom: input.validFrom ?? null,
    validUntil: input.validUntil ?? null,
    overridesId: input.overridesId ?? null,
    basis: input.basis ?? null,
  };
}

export const groupSchema = z
  .object({
    id: z.string().trim().min(1).nullish(),
    seen: z.string().nullish(),
    name: z.string().trim().min(1).max(60),
    brand: z.string().trim().min(1).max(60).nullish(),
    model: z.string().trim().min(1).max(60).nullish(),
    yearFrom: z.number().int().min(1950).max(2100).nullish(),
    yearTo: z.number().int().min(1950).max(2100).nullish(),
    vehicleIds: z.array(z.string().trim().min(1)).max(MEMORY_LIMITS.vehicles).default([]),
  })
  .strict()
  .refine((group) => Boolean(group.brand) === Boolean(group.model), "brand and model go together")
  .refine((group) => group.model || (group.yearFrom == null && group.yearTo == null), "years need a model")
  .refine((group) => group.yearFrom == null || group.yearTo == null || group.yearFrom <= group.yearTo, "years are reversed")
  .refine((group) => group.model || group.vehicleIds.length > 0, "a group needs cars");
