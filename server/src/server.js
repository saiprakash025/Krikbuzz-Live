import { startApplication } from "./startup.js";
import { ensureDemoMatch } from "./services/demoMatch.service.js";
import { ensurePracticeMatch } from "./services/practiceMatch.service.js";
import { loadPrunedFloor } from "./services/retention.service.js";

const forcedExitMs = 10000;

async function main() {
  let application;
  try {
    application = await startApplication();
  } catch (error) {
    // Configuration messages are written by this project and name no values.
    const detail =
      error.step === "configuration"
        ? error.message
        : [error.reason ?? error.name, error.code].filter(Boolean).join(" ");
    console.error(`Server startup failed during ${error.step}: ${detail}`);
    process.exitCode = 1;
    // Backstop only: unref means it fires just when another handle stays open.
    setTimeout(() => process.exit(1), forcedExitMs).unref();
    return;
  }

  try {
    await ensurePracticeMatch();
    await loadPrunedFloor(await ensureDemoMatch());
  } catch {
    console.error("Match preparation failed");
  }

  const handleShutdown = () => {
    void application.shutdown().catch(() => {
      console.error("KRiKBUZZ LIVE server shutdown failed");
      process.exitCode = 1;
    });
  };

  process.on("SIGINT", handleShutdown);
  process.on("SIGTERM", handleShutdown);
}

main();
