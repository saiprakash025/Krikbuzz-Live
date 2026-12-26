import { expect, jest, test } from "@jest/globals";
import { createPooledGenerator } from "../src/services/commentaryPool.js";
import { lineupFor, squads } from "../src/utils/lineup.js";
import { playerStatistics } from "../src/utils/playerStats.js";

test("reuses commentary for the same outcome", async () => {
  const generate = jest.fn(async () => "Four!");
  const pooled = createPooledGenerator({ generate, variants: 1 });
  const ball = { runs: 4, wicket: false };
  await pooled("key", ball);
  await expect(pooled("key", ball)).resolves.toBe("Four!");
  expect(generate).toHaveBeenCalledTimes(1);
});

test("the tenth wicket ends the innings", () => {
  const [blue] = squads;
  const last = { innings: 1, over: 9, wicket: true, runs: 0, batter: blue[10], nonStriker: blue[3] };
  expect(lineupFor(last, { innings: 1, over: 9 })).toEqual({ allOut: true });
});

test("finds the top scorer without counting extras", () => {
  const stats = playerStatistics([
    { innings: 1, batter: "A", runs: 4, wicket: false },
    { innings: 1, batter: "B", runs: 5, extraType: "wide", extraRuns: 5, wicket: false }
  ]);
  expect(stats.topScorers).toMatchObject([{ name: "A", runs: 4, ballsFaced: 1 }]);
});
