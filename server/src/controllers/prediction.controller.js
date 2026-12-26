import * as predictionService from "../services/prediction.service.js";

export async function submitPrediction(request, response, next) {
  try {
    const result = await predictionService.submitPrediction(
      request.resolvedMatch.matchId,
      request.user.id,
      request.body,
      { publicMatchId: request.resolvedMatch.publicId }
    );
    response.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getMatchLeaderboard(request, response, next) {
  try {
    const result = await predictionService.getMatchLeaderboard(
      request.resolvedMatch.matchId
    );
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
