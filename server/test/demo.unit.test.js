import { afterEach, expect, jest, test } from "@jest/globals";
import Match from "../src/models/Match.js";
import { ensureDemoMatch } from "../src/services/demoMatch.service.js";
import { createDemoSimulator, nextDelivery } from "../src/services/demoSimulator.service.js";

const chain = (value) => ({ select: () => ({ lean: async () => value }) });

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("reuses an existing demo match", async () => {
  jest.spyOn(Match, "findOne").mockReturnValue(chain({ _id: "a" }));
  const create = jest.spyOn(Match, "create");

  await expect(ensureDemoMatch()).resolves.toBe("a");
  expect(create).not.toHaveBeenCalled();
});

test("uses the winner when creation races", async () => {
  jest
    .spyOn(Match, "findOne")
    .mockReturnValueOnce(chain(null))
    .mockReturnValueOnce(chain({ _id: "winner" }));
  jest.spyOn(Match, "create").mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));

  await expect(ensureDemoMatch()).resolves.toBe("winner");
});

test("progression stays valid across overs and innings", () => {
  let last;
  for (let index = 0; index < 240; index += 1) {
    last = nextDelivery(last, () => 0.5);
    expect(last.ball).toBe((index % 6) + 1);
    expect(last.over).toBe(Math.floor((index % 120) / 6) + 1);
    expect(last.innings).toBe(Math.floor(index / 120) + 1);
  }
});

test("wides and no-balls do not consume a legal ball", () => {
  const wideRandom = [0.9, 0.01, 0.5];
  const wide = nextDelivery(undefined, () => wideRandom.shift());
  expect(wide).toMatchObject({ over: 1, ball: 1, extraType: "wide", extraRuns: 1, runs: 2 });

  const nextRandom = [0.9, 0.5, 0.5];
  const afterWide = nextDelivery(wide, () => nextRandom.shift());
  expect(afterWide).toMatchObject({ over: 1, ball: 1, extraType: "none" });
});

test("resumes from stored state, never overlaps and drains on stop", async () => {
  jest.useFakeTimers();
  const gate = deferred();
  const appendBall = jest.fn(() => gate.promise);
  const simulator = createDemoSimulator({
    ensureMatch: async () => "m",
    loadLast: async () => ({ innings: 1, over: 2, ball: 6 }),
    appendBall,
    intervalMs: 100
  });

  simulator.start();
  await jest.advanceTimersByTimeAsync(1000);
  expect(appendBall).toHaveBeenCalledTimes(1);
  expect(appendBall.mock.calls[0][1]).toMatchObject({ over: 3, ball: 1 });

  let stopped = false;
  const stopping = simulator.stop().then(() => {
    stopped = true;
  });
  await jest.advanceTimersByTimeAsync(1000);
  expect(stopped).toBe(false);

  gate.resolve();
  await stopping;
  await jest.advanceTimersByTimeAsync(1000);
  expect(appendBall).toHaveBeenCalledTimes(1);
});
