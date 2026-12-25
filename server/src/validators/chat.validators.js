import { z } from "zod";

const messageIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid message ID");

const limitSchema = z
  .string()
  .regex(/^\d+$/, "limit must be a positive integer")
  .transform(Number)
  .refine(
    (limit) => Number.isSafeInteger(limit) && limit >= 1 && limit <= 50,
    "limit must be between 1 and 50"
  );

export const chatBodySchema = z
  .object({
    text: z.string().trim().min(1).max(500)
  })
  .strict();

export const chatHistoryQuerySchema = z
  .object({
    before: messageIdSchema.optional(),
    limit: limitSchema.optional()
  })
  .strict()
  .transform(({ before, limit }) => ({
    before,
    limit: limit ?? 50
  }));

export const askBodySchema = z
  .object({
    question: z.string().trim().min(1).max(1000)
  })
  .strict();
