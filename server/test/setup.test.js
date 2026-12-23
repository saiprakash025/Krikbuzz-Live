import { expect, jest, test } from "@jest/globals";
import mongoose from "mongoose";
import { getTestDatabaseUri, startTestDatabase } from "./setup.js";

test("requires MONGODB_TEST_URI even when MONGODB_URI is available", () => {
  expect(() =>
    getTestDatabaseUri({
      MONGODB_URI: "mongodb://localhost:27017/krickbuzz_live"
    })
  ).toThrow("MONGODB_TEST_URI is required for backend tests");
});

test("rejects the application database before connecting or cleaning data", async () => {
  const previousTestUri = process.env.MONGODB_TEST_URI;
  const previousCleanupProbe = mongoose.connection.collections.testCleanupProbe;
  const cleanupProbe = { deleteMany: jest.fn() };
  const connectSpy = jest
    .spyOn(mongoose, "connect")
    .mockRejectedValue(new Error("Unexpected connection attempt"));

  process.env.MONGODB_TEST_URI = "mongodb://localhost:27017/krickbuzz_live";
  mongoose.connection.collections.testCleanupProbe = cleanupProbe;

  try {
    await expect(startTestDatabase()).rejects.toThrow(
      "MONGODB_TEST_URI must target krickbuzz_live_test"
    );
    expect(connectSpy).not.toHaveBeenCalled();
    expect(cleanupProbe.deleteMany).not.toHaveBeenCalled();
  } finally {
    if (previousTestUri === undefined) {
      delete process.env.MONGODB_TEST_URI;
    } else {
      process.env.MONGODB_TEST_URI = previousTestUri;
    }

    if (previousCleanupProbe === undefined) {
      delete mongoose.connection.collections.testCleanupProbe;
    } else {
      mongoose.connection.collections.testCleanupProbe = previousCleanupProbe;
    }

    connectSpy.mockRestore();
  }
});
