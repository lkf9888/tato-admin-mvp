import { z } from "zod";

/**
 * The send body, checked for shape before it reaches the contracts code,
 * which then makes every check the send dialog makes (template, roles,
 * choices, sender fields, order). Shared by the preview and the send, so
 * what previews cleanly is exactly what sends.
 *
 * The caps are the send code's own (a sender field's text is cut at 5,000
 * characters, copies go to at most 10 addresses), or looser where it has
 * none, so the API never refuses a send the page would make. Over 10 copy
 * addresses is refused here rather than silently cut to 10.
 */
export const agentSendSchema = z.object({
  templateId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(500),
  message: z.string().max(20_000).nullish(),
  orderId: z.string().trim().min(1).nullish(),
  recipients: z
    .array(
      z.object({
        roleIndex: z.number().int().min(1),
        name: z.string().max(200).optional(),
        email: z.string().max(320).optional(),
        skip: z.boolean().optional(),
      }),
    )
    .max(20)
    .default([]),
  choices: z.record(z.string(), z.string()).optional(),
  senderValues: z
    .array(
      z.object({
        fieldId: z.string().min(1),
        value: z.string().max(5_000).optional(),
        checked: z.boolean().optional(),
      }),
    )
    .max(500)
    .optional(),
  ccEmails: z.array(z.string().max(320)).max(10).optional(),
  expiresInDays: z.number().int().min(1).max(365).nullish(),
  reminderEveryDays: z.number().int().min(1).max(30).nullish(),
});

export async function parseSendBody(request: Request) {
  return agentSendSchema.safeParse(await request.json().catch(() => null));
}
