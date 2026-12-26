import * as chatService from "../services/chat.service.js";

export async function getChatHistory(request, response, next) {
  try {
    const result = await chatService.getChatHistory(
      request.resolvedMatch.matchId,
      request.validatedQuery,
      { publicMatchId: request.resolvedMatch.publicId }
    );
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function sendChatMessage(request, response, next) {
  try {
    const message = await chatService.sendChatMessage(
      request.resolvedMatch.matchId,
      request.user.id,
      request.user.name,
      request.body.text,
      request.app.locals.config.geminiApiKey,
      { publicMatchId: request.resolvedMatch.publicId }
    );
    response.status(201).json({ message });
  } catch (error) {
    next(error);
  }
}

export async function askMatchQuestion(request, response, next) {
  try {
    const result = await chatService.askMatchQuestion(
      request.resolvedMatch.matchId,
      request.body.question,
      request.app.locals.config.geminiApiKey
    );
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
