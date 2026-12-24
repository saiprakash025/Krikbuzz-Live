import { Router } from "express";
import { getBallHistory, listMatches } from "../controllers/match.controller.js";
import {
  getMatchLeaderboard,
  submitPrediction
} from "../controllers/prediction.controller.js";
import authenticate from "../middleware/auth.middleware.js";
import validate from "../middleware/validate.middleware.js";
import {
  ballHistoryQuerySchema,
  matchIdParamsSchema
} from "../validators/match.validators.js";
import { predictionBodySchema } from "../validators/prediction.validators.js";

const router = Router();

router.get("/", listMatches);
router.get(
  "/:id/balls",
  validate(matchIdParamsSchema, "params"),
  validate(ballHistoryQuerySchema, "query"),
  getBallHistory
);
router.post(
  "/:id/predictions",
  authenticate,
  validate(matchIdParamsSchema, "params"),
  validate(predictionBodySchema),
  submitPrediction
);
router.get(
  "/:id/leaderboard",
  validate(matchIdParamsSchema, "params"),
  getMatchLeaderboard
);

export default router;
