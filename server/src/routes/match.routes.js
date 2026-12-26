import { Router } from "express";
import {
  askMatchQuestion,
  getChatHistory,
  sendChatMessage
} from "../controllers/chat.controller.js";
import { getBallHistory, listMatches } from "../controllers/match.controller.js";
import {
  getMatchLeaderboard,
  submitPrediction
} from "../controllers/prediction.controller.js";
import { getInningsSummary } from "../controllers/summary.controller.js";
import { simulateMatch } from "../controllers/simulation.controller.js";
import authenticate from "../middleware/auth.middleware.js";
import authorize from "../middleware/authorize.middleware.js";
import {
  chatMessageLimiter,
  matchAskLimiter,
  matchSimulationLimiter
} from "../middleware/rateLimit.middleware.js";
import resolveMatchParam from "../middleware/resolveMatch.middleware.js";
import validate from "../middleware/validate.middleware.js";
import {
  askBodySchema,
  chatBodySchema,
  chatHistoryQuerySchema
} from "../validators/chat.validators.js";
import {
  ballHistoryQuerySchema,
  matchIdParamsSchema
} from "../validators/match.validators.js";
import { predictionBodySchema } from "../validators/prediction.validators.js";
import { simulationBodySchema } from "../validators/simulation.validators.js";

const router = Router();

router.get(
  "/:id/innings-summary",
  validate(matchIdParamsSchema, "params"),
  resolveMatchParam,
  getInningsSummary
);

router.get("/", listMatches);
router.get(
  "/:id/chat",
  validate(matchIdParamsSchema, "params"),
  validate(chatHistoryQuerySchema, "query"),
  resolveMatchParam,
  getChatHistory
);
router.post(
  "/:id/chat",
  authenticate,
  validate(matchIdParamsSchema, "params"),
  validate(chatBodySchema),
  chatMessageLimiter,
  resolveMatchParam,
  sendChatMessage
);
router.post(
  "/:id/ask",
  authenticate,
  validate(matchIdParamsSchema, "params"),
  validate(askBodySchema),
  matchAskLimiter,
  resolveMatchParam,
  askMatchQuestion
);
router.get(
  "/:id/balls",
  validate(matchIdParamsSchema, "params"),
  validate(ballHistoryQuerySchema, "query"),
  resolveMatchParam,
  getBallHistory
);
router.post(
  "/:id/predictions",
  authenticate,
  validate(matchIdParamsSchema, "params"),
  validate(predictionBodySchema),
  resolveMatchParam,
  submitPrediction
);
router.post(
  "/:id/simulate",
  authenticate,
  authorize("admin"),
  validate(matchIdParamsSchema, "params"),
  validate(simulationBodySchema),
  matchSimulationLimiter,
  resolveMatchParam,
  simulateMatch
);
router.get(
  "/:id/leaderboard",
  validate(matchIdParamsSchema, "params"),
  resolveMatchParam,
  getMatchLeaderboard
);

export default router;
