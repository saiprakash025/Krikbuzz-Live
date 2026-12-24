import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid match ID");

const sinceSchema = z
  .string()
  .regex(/^\d+$/, "since must be a non-negative integer")
  .transform(Number)
  .refine(Number.isSafeInteger, "since must be a safe integer");

export const matchIdParamsSchema = z.object({
  id: objectIdSchema
});

export const ballHistoryQuerySchema = z
  .object({
    since: sinceSchema.optional()
  })
  .transform(({ since }) => ({ since: since ?? 0 }));

export const ballDataSchema = z
  .object({
    innings: z.number().int().positive(),
    over: z.number().int().positive(),
    ball: z.number().int().positive(),
    runs: z.number().int().nonnegative(),
    wicket: z.boolean()
  })
  .strict();
