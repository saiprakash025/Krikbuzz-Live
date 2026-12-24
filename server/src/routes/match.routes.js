import { Router } from "express";
import { getBallHistory, listMatches } from "../controllers/match.controller.js";
import validate from "../middleware/validate.middleware.js";
import {
  ballHistoryQuerySchema,
  matchIdParamsSchema
} from "../validators/match.validators.js";

const router = Router();

router.get("/", listMatches);
router.get(
  "/:id/balls",
  validate(matchIdParamsSchema, "params"),
  validate(ballHistoryQuerySchema, "query"),
  getBallHistory
);

export default router;
