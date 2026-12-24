import { z } from "zod";
import { predictionBuckets } from "../models/Prediction.js";

export const predictionBodySchema = z
  .object({
    innings: z.number().int().positive().safe(),
    over: z.number().int().positive().safe(),
    bucket: z.enum(predictionBuckets)
  })
  .strict();
