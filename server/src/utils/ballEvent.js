export function toPublicBallEvent(
  ballEvent,
  publicMatchId = String(ballEvent.matchId),
  { includeCommentary = false } = {}
) {
  const publicEvent = {
    id: String(ballEvent._id ?? ballEvent.id),
    matchId: String(publicMatchId),
    seq: ballEvent.seq,
    data: ballEvent.data,
    createdAt: ballEvent.createdAt
  };

  if (includeCommentary && ballEvent.commentary) {
    publicEvent.commentary = ballEvent.commentary;
  }

  return publicEvent;
}
