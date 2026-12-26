import { z } from "zod";
import { DEMO_PUBLIC_ID } from "../utils/matchIdentifier.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid match ID");

const sinceSchema = z
  .string()
  .regex(/^\d+$/, "since must be a non-negative integer")
  .transform(Number)
  .refine(Number.isSafeInteger, "since must be a safe integer");

export const matchIdParamsSchema = z.object({
  id: z.union([z.literal(DEMO_PUBLIC_ID), objectIdSchema], {
    error: "Invalid match ID"
  })
});

// Without `limit`, REST returns every retained ball after `since`.
// Largest page a caller can request, and the page size of /ws replay.
export const BALL_PAGE_MAX = 1000;

const limitSchema = z
  .string()
  .regex(/^\d+$/, "limit must be a positive integer")
  .transform(Number)
  .refine((value) => value >= 1 && value <= BALL_PAGE_MAX, `limit must be from 1 to ${BALL_PAGE_MAX}`);

export const ballHistoryQuerySchema = z
  .object({
    since: sinceSchema.optional(),
    limit: limitSchema.optional()
  })
  .transform(({ since, limit }) => ({
    since: since ?? 0,
    limit
  }));

export const ballDataSchema = z
  .object({
    innings: z.number().int().positive(),
    over: z.number().int().positive(),
    ball: z.number().int().positive(),
    // Total team runs on this delivery, including extras.
    runs: z.number().int().nonnegative(),
    extraType: z.enum(["none", "wide", "no-ball", "bye", "leg-bye"]).default("none"),
    extraRuns: z.number().int().nonnegative().default(0),
    wicket: z.boolean(),
    batter: z.string().trim().min(1).max(60).optional(),
    nonStriker: z.string().trim().min(1).max(60).optional(),
    bowler: z.string().trim().min(1).max(60).optional()
  })
  .strict()
  .superRefine((data, context) => {
    if (data.extraRuns > data.runs) {
      context.addIssue({ code: "custom", path: ["extraRuns"], message: "extraRuns cannot exceed total runs" });
    }
    if (data.extraType === "none" && data.extraRuns !== 0) {
      context.addIssue({ code: "custom", path: ["extraRuns"], message: "extraRuns must be zero when extraType is none" });
    }
    if (["wide", "no-ball", "bye", "leg-bye"].includes(data.extraType) && data.extraRuns < 1) {
      context.addIssue({ code: "custom", path: ["extraRuns"], message: "An extras delivery must include at least one extra run" });
    }
  });
