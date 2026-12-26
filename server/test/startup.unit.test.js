import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { EventEmitter } from "node:events";
import { startApplication } from "../src/startup.js";

let calls;
beforeEach(() => {
  calls = [];
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const record = (name) => jest.fn(async () => {
  calls.push(name);
});

function makeDeps({ listenError, config = {} } = {}) {
  const server = new EventEmitter();
  server.listening = false;
  server.listen = (_port, done) => {
    if (listenError) {
      setImmediate(() => server.emit("error", listenError));
      return;
    }
    server.listening = true;
    done();
  };
  server.close = (done) => {
    calls.push("http");
    server.listening = false;
    done();
  };
  const simulator = { start: jest.fn(), stop: record("simulator") };
  const worker = { start: jest.fn(), stop: record("worker") };
  return {
    simulator,
    worker,
    deps: {
      readEnvironment: () => ({ port: 1, nodeEnv: "development", ...config }),
      connectDatabase: jest.fn(async () => {}),
      disconnectDatabase: record("disconnect"),
      ensureDemoMatch: jest.fn(async () => {}),
      createDemoSimulator: () => simulator,
      createCommentaryWorker: () => worker,
      createHttpServer: () => server,
      attachWebSocketServer: () => record("websocket")
    }
  };
}

test("a database failure starts nothing", async () => {
  const { deps } = makeDeps();
  deps.connectDatabase.mockRejectedValue(new Error("Database startup failed"));

  await expect(startApplication(deps)).rejects.toMatchObject({ step: "database" });
  expect(calls).toEqual([]);
});

test("a busy port releases everything, disconnecting last", async () => {
  const listenError = Object.assign(new Error("in use"), { code: "EADDRINUSE" });
  const { deps, simulator, worker } = makeDeps({ listenError });

  await expect(startApplication(deps)).rejects.toMatchObject({ step: "listen" });
  expect(simulator.start).not.toHaveBeenCalled();
  expect(worker.start).not.toHaveBeenCalled();
  expect(calls.slice(-2)).toEqual(["worker", "disconnect"]);
  expect(calls).toContain("websocket");
});

test("a failure after the worker starts closes the listening server", async () => {
  const { deps, simulator } = makeDeps();
  simulator.start.mockImplementation(() => {
    throw new Error("boom");
  });

  await expect(startApplication(deps)).rejects.toThrow("boom");
  expect(calls).toEqual(expect.arrayContaining(["http", "simulator", "worker", "disconnect"]));
  expect(calls[calls.length - 1]).toBe("disconnect");
});

test("demo failure is not fatal and shutdown runs once", async () => {
  const { deps } = makeDeps();
  deps.ensureDemoMatch.mockRejectedValue(new Error("demo"));
  const application = await startApplication(deps);
  await Promise.all([application.shutdown(), application.shutdown()]);

  expect(deps.disconnectDatabase).toHaveBeenCalledTimes(1);
});

test("integration-test mode does not start the simulator", async () => {
  const { deps, simulator, worker } = makeDeps({ config: { localIntegrationTestMode: true } });
  const application = await startApplication(deps);

  expect(worker.start).toHaveBeenCalledTimes(1);
  expect(simulator.start).not.toHaveBeenCalled();
  await application.shutdown();
});
