import { afterEach, describe, expect, jest, test } from "@jest/globals";
import request from "supertest";
import { createApp } from "../src/app.js";
import BallCommentary from "../src/models/BallCommentary.js";
import BallEvent from "../src/models/BallEvent.js";
import Match from "../src/models/Match.js";
import { getBallHistory, getRecentCommentary } from "../src/services/match.service.js";
import { resolveMatch } from "../src/services/matchResolver.service.js";
import {
  
  BALL_PAGE_MAX,
  ballHistoryQuerySchema,
  ballDataSchema,
  matchIdParamsSchema
} from "../src/validators/match.validators.js";

const oid = "65f000000000000000000001";
const chain = (value) => ({ select: () => ({ lean: async () => value }) });

afterEach(() => jest.restoreAllMocks());

function fakeStore(count) {
  jest.spyOn(Match, "findOne").mockReturnValue(chain({ _id: oid, publicId: "demo" }));
  const balls = Array.from({ length: count }, (_, index) => ({
    _id: `id${index + 1}`,
    matchId: oid,
    seq: index + 1,
    data: { innings: 1, over: 1, ball: 1, runs: 1, wicket: false },
    createdAt: new Date(0)
  }));
  jest.spyOn(BallEvent, "find").mockImplementation(({ seq }) => {
    let rows = balls.filter((ball) => ball.seq > seq.$gt);
    const query = {
      select: () => query,
      sort: () => query,
      limit: (size) => {
        rows = rows.slice(0, size);
        return query;
      },
      lean: async () => rows
    };
    return query;
  });
  return jest
    .spyOn(BallCommentary, "find")
    .mockReturnValue(chain([{ seq: 1, text: "t", source: "ai", createdAt: new Date(0) }]));
}

describe("match identifiers", () => {
  test("accepts only exact demo or an ObjectId", () => {
    for (const id of ["demo", oid, oid.toUpperCase()]) {
      expect(matchIdParamsSchema.safeParse({ id }).success).toBe(true);
    }
    for (const id of ["DEMO", "Demo", "abc", ""]) {
      expect(matchIdParamsSchema.safeParse({ id }).success).toBe(false);
    }
  });

  test("reports the demo match as demo even when resolved by ObjectId", async () => {
    const find = jest
      .spyOn(Match, "findOne")
      .mockReturnValue(chain({ _id: oid, publicId: "demo" }));

    await expect(resolveMatch("demo")).resolves.toEqual({ matchId: oid, publicId: "demo" });
    await expect(resolveMatch(oid)).resolves.toEqual({ matchId: oid, publicId: "demo" });
    expect(find.mock.calls).toEqual([[{ publicId: "demo" }], [{ _id: oid }]]);
  });

  test("reports another match by ObjectId and rejects a missing one", async () => {
    const find = jest.spyOn(Match, "findOne").mockReturnValue(chain({ _id: oid }));
    await expect(resolveMatch(oid)).resolves.toEqual({ matchId: oid, publicId: oid });
    find.mockReturnValue(chain(null));
    await expect(resolveMatch(oid)).rejects.toMatchObject({ code: "MATCH_NOT_FOUND" });
  });
});

describe("ball history paging", () => {
  test("validates limit", () => {
    expect(ballHistoryQuerySchema.parse({})).toEqual({ since: 0 });
    expect(ballHistoryQuerySchema.parse({ limit: String(BALL_PAGE_MAX) }).limit).toBe(BALL_PAGE_MAX);
    for (const limit of ["0", String(BALL_PAGE_MAX + 1), "-1", "1.5", ["1", "2"]]) {
      expect(ballHistoryQuerySchema.safeParse({ limit }).success).toBe(false);
    }
  });

  test("internal calls without limit return every ball and no paging fields", async () => {
    fakeStore(5);
    const result = await getBallHistory(oid, 0, { publicMatchId: "demo" });

    expect(Object.keys(result)).toEqual(["balls"]);
    expect(result.balls.map((ball) => ball.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(result.balls[0]).toMatchObject({ matchId: "demo", commentary: { text: "t" } });
  });

  test("pages reach every ball in order", async () => {
    const commentary = fakeStore(5);
    const seen = [];
    let since = 0;
    let page;
    do {
      page = await getBallHistory(oid, since, { limit: 2 });
      seen.push(...page.balls.map((ball) => ball.seq));
      since = page.nextSince;
    } while (page.hasMore);

    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(commentary.mock.calls[0][0].seq).toEqual({ $gt: 0, $lte: 2 });
  });

  test("does not query commentary when it is not wanted", async () => {
    const commentary = fakeStore(2);
    const result = await getBallHistory(oid, 0, { includeCommentary: false });

    expect(commentary).not.toHaveBeenCalled();
    expect(result.balls[0]).not.toHaveProperty("commentary");
  });

  const app = createApp({ nodeEnv: "test" });
  const get = (query = "") => request(app).get(`/api/matches/demo/balls${query}`);
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const seqsOf = (response) => response.body.balls.map((ball) => ball.seq);

  test("REST pages with limit=100 without gaps or repeats", async () => {
    fakeStore(250);
    const pages = [await get("?limit=100")];
    while (pages.at(-1).body.hasMore && pages.length < 5) {
      pages.push(await get(`?limit=100&since=${pages.at(-1).body.nextSince}`));
    }

    expect(Object.keys(pages[0].body)).toEqual(["balls", "hasMore", "nextSince"]);
    expect(pages.map((page) => page.body.balls.length)).toEqual([100, 100, 50]);
    expect(pages.map((page) => page.body.nextSince)).toEqual([100, 200, 250]);
    expect(pages.flatMap(seqsOf)).toEqual(range(1, 250));
  });

  test("REST honors an explicit limit up to the maximum", async () => {
    fakeStore(1005);
    const small = await get("?since=3&limit=2");
    const largest = await get(`?limit=${BALL_PAGE_MAX}`);
    const rest = await get(`?since=1000&limit=${BALL_PAGE_MAX}`);
    const end = await get("?since=1005");

    expect(seqsOf(small)).toEqual([4, 5]);
    expect(seqsOf(largest)).toEqual(range(1, 1000));
    expect(largest.body.hasMore).toBe(true);
    expect(seqsOf(rest)).toEqual(range(1001, 1005));
    expect(rest.body.hasMore).toBe(false);
    expect(end.body).toEqual({ balls: [], hasMore: false, nextSince: 1005 });
  });

  test.each(["0", "1001", "-1", "1.5", "abc", ""])("REST rejects limit=%s", async (limit) => {
    fakeStore(1);
    const response = await get(`?limit=${limit}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  test("replays recent commentary in ascending order", async () => {
    const record = (seq) => ({ seq, text: `t${seq}`, source: "ai", createdAt: new Date(0) });
    const limit = jest.fn(() => ({ lean: async () => [record(2), record(1)] }));
    jest
      .spyOn(BallCommentary, "find")
      .mockReturnValue({ select: () => ({ sort: () => ({ limit }) }) });

    const frames = await getRecentCommentary(oid, "demo");

    expect(limit).toHaveBeenCalledWith(50);
    expect(frames.map((frame) => [frame.type, frame.matchId, frame.seq])).toEqual([
      ["commentary", "demo", 1],
      ["commentary", "demo", 2]
    ]);
  });
});

describe("delivery extras and legal-ball validation", () => {
  const base = { innings: 1, over: 1, ball: 1, runs: 1, wicket: false };

  test("defaults legacy deliveries to no extras", () => {
    expect(ballDataSchema.parse(base)).toMatchObject({ extraType: "none", extraRuns: 0 });
  });

  test.each([
    [{ ...base, runs: 2, extraType: "wide", extraRuns: 1 }],
    [{ ...base, runs: 2, extraType: "no-ball", extraRuns: 1 }],
    [{ ...base, runs: 1, extraType: "bye", extraRuns: 1 }],
    [{ ...base, runs: 1, extraType: "leg-bye", extraRuns: 1 }]
  ])("accepts valid extras: %j", (delivery) => {
    expect(ballDataSchema.safeParse(delivery).success).toBe(true);
  });

  test.each([
    { ...base, extraType: "wide", extraRuns: 0 },
    { ...base, extraType: "none", extraRuns: 1 },
    { ...base, runs: 1, extraType: "no-ball", extraRuns: 2 },
    { ...base, extraType: "penalty", extraRuns: 1 }
  ])("rejects invalid extras: %j", (delivery) => {
    expect(ballDataSchema.safeParse(delivery).success).toBe(false);
  });
});
