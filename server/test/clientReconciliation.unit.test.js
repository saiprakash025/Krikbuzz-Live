import { afterEach, expect, jest, test } from "@jest/globals";
import {
  absorbFeedCommentary,
  appendBalls,
  createBallFeed,
  maxVisibleBalls
} from "../../client/src/utils/ballFeed.js";
import { forEachBallPage } from "../../client/src/utils/ballPages.js";
import { mergeCommentary } from "../../client/src/utils/commentary.js";
import { createCommentaryReconciler } from "../../client/src/utils/commentaryReconciler.js";

const ball = (seq, extra = {}) => ({
  seq,
  data: { innings: 1, runs: 1, wicket: false },
  createdAt: "1970-01-01T00:00:00.000Z",
  ...extra
});
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => ball(from + i));
const line = { text: "t" };
const flush = () => new Promise((resolve) => setImmediate(resolve));

afterEach(() => jest.useRealTimers());

function setup(pageSize = 2, count = 5) {
  const have = new Map();
  const balls = range(1, count);
  const waiting = [];
  const fetchHistory = jest.fn(
    (since) =>
      new Promise((resolve, reject) => {
        const rows = balls
          .filter((item) => item.seq > since)
          .map((item) => ({ ...item, commentary: line }));
        const page = rows.slice(0, pageSize);
        waiting.push({
          reject,
          resolve: () =>
            resolve({ balls: page, hasMore: rows.length > pageSize, nextSince: page.at(-1)?.seq })
        });
      })
  );
  const reconciler = createCommentaryReconciler({
    getBalls: () => balls,
    hasCommentary: (seq) => have.has(seq),
    fetchHistory,
    onHistory: (history) => history.forEach((item) => have.set(item.seq, item.commentary))
  });
  return { have, balls, waiting, fetchHistory, reconciler };
}

test("feed stays bounded while totals cover every ball once", () => {
  const first = appendBalls(createBallFeed(), range(1, 500));
  const second = appendBalls(first, range(450, 600));

  expect(second.balls).toHaveLength(maxVisibleBalls);
  expect(second.balls[0].seq).toBe(401);
  expect(second.lastSeq).toBe(600);
  expect(second.score.get(1)).toEqual({ runs: 600, wickets: 0, events: 600, legalBalls: 600 });
  expect(appendBalls(second, range(1, 10))).toBe(second);
  expect(() => appendBalls(second, [ball(602)])).toThrow("contiguous");
});

test("commentary is pruned with the feed and first record wins", () => {
  const feed = appendBalls(createBallFeed(), range(1, 300));
  const current = new Map([[1, line]]);
  const next = absorbFeedCommentary(current, feed, [
    { seq: 300, commentary: line },
    { seq: 10_000, commentary: line }
  ]);

  expect([...next.keys()]).toEqual([300]);
  expect(mergeCommentary(next, [{ seq: 300, commentary: { text: "other" } }])).toBe(next);
});

test("paging stops when complete and refuses a stuck cursor", async () => {
  const seen = [];
  await forEachBallPage(
    async (since) => ({ balls: [ball(since + 1)], hasMore: since < 2, nextSince: since + 1 }),
    0,
    (balls) => seen.push(...balls.map((item) => item.seq))
  );
  expect(seen).toEqual([1, 2, 3]);
  await expect(
    forEachBallPage(async () => ({ balls: [], hasMore: true, nextSince: 0 }), 0, () => {})
  ).rejects.toThrow("did not advance");
});

test("fetches all pages one at a time and keeps a request made meanwhile", async () => {
  const { have, balls, waiting, fetchHistory, reconciler } = setup();
  reconciler.request();
  // A reconnect while the first request is still pending.
  reconciler.request();
  expect(fetchHistory).toHaveBeenCalledTimes(1);

  for (let index = 0; index < 3; index += 1) {
    expect(fetchHistory).toHaveBeenCalledTimes(index + 1);
    // Ball processing carries on while the last page is pending.
    if (index === 2) balls.push(ball(6));
    waiting[index].resolve();
    await flush();
  }
  // The remembered request picks up the ball that arrived in the meantime.
  expect(fetchHistory).toHaveBeenCalledTimes(4);
  waiting[3].resolve();
  await flush();
  expect([...have.keys()]).toEqual([1, 2, 3, 4, 5, 6]);
  reconciler.stop();
});

test("stops paging once every visible ball is resolved", async () => {
  const visible = range(1, 2);
  const have = new Map();
  // The server always reports more history.
  const fetchHistory = jest.fn(async (since) => ({
    balls: range(since + 1, since + 2).map((item) => ({ ...item, commentary: line })),
    hasMore: true,
    nextSince: since + 2
  }));
  const reconciler = createCommentaryReconciler({
    getBalls: () => visible,
    hasCommentary: (seq) => have.has(seq),
    fetchHistory,
    onHistory: (history) => history.forEach((item) => have.set(item.seq, item.commentary))
  });

  reconciler.request();
  // Balls 3 and 4 arrive while the first page is pending, so one page is not enough.
  visible.push(...range(3, 4));
  await flush();

  expect(fetchHistory.mock.calls.map(([since]) => since)).toEqual([0, 2]);
  expect([...have.keys()]).toEqual([1, 2, 3, 4]);
  reconciler.stop();
});

test("a settled ball does not keep paging", async () => {
  // Ball 1 has no commentary and is an hour older than ball 2, so it settles.
  const fetchHistory = jest.fn(async () => ({
    balls: [ball(1), ball(2, { createdAt: "1970-01-01T01:00:00.000Z" })],
    hasMore: true,
    nextSince: 2
  }));
  const reconciler = createCommentaryReconciler({
    getBalls: () => [ball(1)],
    hasCommentary: () => false,
    fetchHistory,
    onHistory: () => {}
  });

  reconciler.request();
  await flush();

  expect(fetchHistory).toHaveBeenCalledTimes(1);
  reconciler.stop();
});

test("retries after a failure", async () => {
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });
  const { waiting, fetchHistory, reconciler } = setup();
  reconciler.request();
  waiting[0].reject(new Error("network"));
  await flush();
  await jest.advanceTimersByTimeAsync(5000);

  expect(fetchHistory).toHaveBeenCalledTimes(2);
  reconciler.stop();
});

test("stop discards pending work", async () => {
  const { have, waiting, fetchHistory, reconciler } = setup();
  reconciler.request();
  reconciler.stop();
  waiting[0].resolve();
  await flush();
  reconciler.request();

  expect(have.size).toBe(0);
  expect(fetchHistory).toHaveBeenCalledTimes(1);
});

test("score counts wides and no-balls in runs but not legal balls", () => {
  const deliveries = [
    ball(1, { data: { innings: 1, runs: 2, wicket: false, extraType: "wide", extraRuns: 1 } }),
    ball(2, { data: { innings: 1, runs: 3, wicket: false, extraType: "no-ball", extraRuns: 1 } }),
    ball(3, { data: { innings: 1, runs: 1, wicket: false, extraType: "bye", extraRuns: 1 } }),
    ball(4, { data: { innings: 1, runs: 4, wicket: false, extraType: "none", extraRuns: 0 } })
  ];
  const feed = appendBalls(createBallFeed(), deliveries);
  expect(feed.score.get(1)).toEqual({ runs: 10, wickets: 0, events: 4, legalBalls: 2 });
});
