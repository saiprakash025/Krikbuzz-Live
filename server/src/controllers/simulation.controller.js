import * as simulationService from "../services/simulation.service.js";

export async function simulateMatch(request, response, next) {
  try {
    const result = await simulationService.simulateMatch(
      request.resolvedMatch.matchId,
      request.body.events,
      {
        geminiApiKey: request.app.locals.config.geminiApiKey,
        publicMatchId: request.resolvedMatch.publicId
      }
    );
    response.status(201).json(result);
  } catch (error) {
    next(error);
  }
}
