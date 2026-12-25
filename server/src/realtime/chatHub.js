const subscribersByMatch = new Map();

export function subscribeToChatMessages(matchId, subscriber) {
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

export function publishChatMessage(message) {
  const subscribers = subscribersByMatch.get(
    String(message.matchId).toLowerCase()
  );

  if (!subscribers) {
    return;
  }

  for (const subscriber of [...subscribers]) {
    subscriber(message);
  }
}
