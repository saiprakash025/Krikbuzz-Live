import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";

const teardownWatchdogMs = 15000;
const forceKillGraceMs = 1000;
const jestEntry = fileURLToPath(new URL("../../node_modules/jest/bin/jest.js", import.meta.url));
const serverDirectory = fileURLToPath(new URL("../", import.meta.url));
const child = fork(
  jestEntry,
  ["--runInBand", ...process.argv.slice(2)],
  {
    cwd: serverDirectory,
    execArgv: ["--experimental-vm-modules"],
    stdio: ["inherit", "inherit", "inherit", "ipc"]
  }
);

let teardownStarted = false;
let teardownCompleted = false;
let watchdogExpired = false;
let childClosed = false;
let parentSignal;
let watchdogTimer;
let forceKillTimer;

function clearTimers() {
  clearTimeout(watchdogTimer);
  clearTimeout(forceKillTimer);
  watchdogTimer = undefined;
  forceKillTimer = undefined;
}

function sendSignalToChild(signal) {
  if (childClosed || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  try {
    if (child.kill(signal)) {
      forceKillTimer = setTimeout(() => {
        if (!childClosed && child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
        }
      }, forceKillGraceMs);
    }
  } catch {
    process.stderr.write("[jest-watchdog] Unable to signal the Jest test process.\n");
  }
}

child.on("message", (message) => {
  if (!message || typeof message !== "object") {
    return;
  }

  if (message.type === "database-teardown-completed") {
    if (teardownStarted) {
      teardownCompleted = true;
    }
    return;
  }

  if (message.type !== "database-teardown-started" || teardownStarted) {
    return;
  }

  teardownStarted = true;
  watchdogTimer = setTimeout(() => {
    if (childClosed || child.exitCode !== null || child.signalCode !== null) {
      return;
    }

    watchdogExpired = true;
    const reason = teardownCompleted
      ? "Jest did not exit after database teardown"
      : "Database teardown did not complete";
    process.stderr.write(
      `[jest-watchdog] ${reason} within ${teardownWatchdogMs} ms; terminating the Jest test process.\n`
    );
    sendSignalToChild("SIGTERM");
  }, teardownWatchdogMs);
});

child.on("error", () => {
  clearTimers();
  process.stderr.write("[jest-watchdog] Failed to start the Jest test process.\n");
  process.exitCode = 1;
});

child.on("close", (code) => {
  childClosed = true;
  clearTimers();

  if (watchdogExpired) {
    process.exitCode = 1;
  } else if (parentSignal === "SIGINT") {
    process.exitCode = 130;
  } else if (parentSignal === "SIGTERM") {
    process.exitCode = 143;
  } else {
    process.exitCode = code ?? 1;
  }

  process.removeListener("SIGINT", handleSigint);
  process.removeListener("SIGTERM", handleSigterm);
});

function handleSigint() {
  parentSignal = "SIGINT";
  sendSignalToChild("SIGINT");
}

function handleSigterm() {
  parentSignal = "SIGTERM";
  sendSignalToChild("SIGTERM");
}

process.on("SIGINT", handleSigint);
process.on("SIGTERM", handleSigterm);
