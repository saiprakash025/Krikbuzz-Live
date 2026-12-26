const subscribersByMatch = new Map();
const globalSubscribers = new Set();

export function subscribeToAllBallEvents(subscriber) {
  globalSubscribers.add(subscriber);
  return () => globalSubscribers.delete(subscriber);
}

export function subscribeToBallEvents(matchId, subscriber) {
  const key = String(matchId).toLowerCase();
  let subscribers = subscribersByMatch.get(key);

  if (!subscribers) {
    subscribers = new Set();
    subscribersByMatch.set(key, subscribers);
  }

  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      subscribersByMatch.delete(key);
    }
  };
}

// channelId is the internal ObjectId; the payload carries the public ID.
export function publishBallEvent(ballEvent, channelId = ballEvent.matchId) {
  const subscribers = subscribersByMatch.get(
    String(channelId).toLowerCase()
  );

  for (const subscriber of [...(subscribers ?? [])]) {
    subscriber(ballEvent);
  }

  // Runs after live delivery, and a failure here never affects the append.
  for (const subscriber of globalSubscribers) {
    try {
      subscriber(ballEvent, channelId);
    } catch {
      console.error("[ball-events] background subscriber failed");
    }
  }
}
