import * as summaryService from "../services/inningsSummary.service.js";

export async function getInningsSummary(request, response, next) {
  try {
    const summary = await summaryService.getInningsSummary(
      // Same key source as the other AI features.
      request.app.locals.config.geminiApiKey,
      request.resolvedMatch.matchId
    );
    response.status(200).json({ summary });
  } catch (error) {
    next(error);
  }
}
