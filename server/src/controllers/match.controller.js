import * as matchService from "../services/match.service.js";

export async function listMatches(_request, response, next) {
  try {
    const result = await matchService.listMatches();
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getBallHistory(request, response, next) {
  try {
    const result = await matchService.getBallHistory(
      request.params.id,
      request.validatedQuery.since
    );
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
