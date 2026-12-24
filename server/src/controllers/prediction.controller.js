import * as predictionService from "../services/prediction.service.js";

export async function submitPrediction(request, response, next) {
  try {
    const result = await predictionService.submitPrediction(
      request.params.id,
      request.user.id,
      request.body
    );
    response.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getMatchLeaderboard(request, response, next) {
  try {
    const result = await predictionService.getMatchLeaderboard(
      request.params.id
    );
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
