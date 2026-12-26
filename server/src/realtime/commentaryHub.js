const subscribersByMatch = new Map();

export function subscribeToCommentary(matchId, subscriber) {
  const key = String(matchId).toLowerCase();
  const subscribers = subscribersByMatch.get(key) ?? new Set();
  subscribersByMatch.set(key, subscribers.add(subscriber));
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0 && subscribersByMatch.get(key) === subscribers) {
      subscribersByMatch.delete(key);
    }
  };
}

export function publishCommentary(frame, channelId) {
  for (const subscriber of subscribersByMatch.get(String(channelId).toLowerCase()) ?? []) {
    subscriber(frame);
  }
}
