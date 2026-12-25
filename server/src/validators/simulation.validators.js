import { z } from "zod";
import { ballDataSchema } from "./match.validators.js";

export const MAX_SIMULATION_EVENTS = 30;

export const simulationBodySchema = z
  .object({
    events: z
      .array(ballDataSchema)
      .min(1)
      .max(MAX_SIMULATION_EVENTS)
  })
  .strict();
