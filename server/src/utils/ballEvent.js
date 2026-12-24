export function toPublicBallEvent(ballEvent) {
  return {
    id: String(ballEvent._id ?? ballEvent.id),
    matchId: String(ballEvent.matchId),
    seq: ballEvent.seq,
    data: ballEvent.data,
    createdAt: ballEvent.createdAt
  };
}
