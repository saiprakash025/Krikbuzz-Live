import * as simulationService from "../services/simulation.service.js";

export async function simulateMatch(request, response, next) {
  try {
    const result = await simulationService.simulateMatch(
      request.params.id,
      request.body.events,
      { geminiApiKey: request.app.locals.config.geminiApiKey }
    );
    response.status(201).json(result);
  } catch (error) {
    next(error);
  }
}
