import { afterEach, expect, jest, test } from "@jest/globals";
import {
  answerMatchQuestion,
  moderateChatMessage
} from "../src/services/gemini.service.js";

const apiKey = "test-only-gemini-key";
const originalFetch = global.fetch;
const expectedEndpoint =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

function mockGeminiResponse(text, status = 200) {
  const mockedFetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    text: async () =>
      JSON.stringify({
        candidates: [{ content: { parts: [{ text }] } }]
      })
  });
  global.fetch = mockedFetch;
  return mockedFetch;
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test("answers match questions using the supported model and parses text", async () => {
  const mockedFetch = mockGeminiResponse("The match is live.");
  const context = {
    match: { name: "Test Match", status: "live" },
    inningsStatistics: [],
    recentBalls: []
  };

  await expect(
    answerMatchQuestion(apiKey, "What is the match status?", context)
  ).resolves.toBe("The match is live.");

  expect(mockedFetch).toHaveBeenCalledTimes(1);
  const [url, options] = mockedFetch.mock.calls[0];
  expect(url).toBe(expectedEndpoint);
  expect(options.method).toBe("POST");
  expect(options.headers["x-goog-api-key"]).toBe(apiKey);
  const body = JSON.parse(options.body);
  expect(body.contents[0].parts[0].text).toContain(
    "What is the match status?"
  );
  expect(body.generationConfig).toEqual({ maxOutputTokens: 512 });
});

test("moderates messages with JSON output and parses the allowed flag", async () => {
  const mockedFetch = mockGeminiResponse('{"allowed":false}');

  await expect(
    moderateChatMessage(apiKey, "This message is not allowed")
  ).resolves.toBe(false);

  expect(mockedFetch).toHaveBeenCalledTimes(1);
  const [url, options] = mockedFetch.mock.calls[0];
  expect(url).toBe(expectedEndpoint);
  const body = JSON.parse(options.body);
  expect(body.contents[0].parts[0].text).toContain(
    "This message is not allowed"
  );
  expect(body.generationConfig).toEqual({
    maxOutputTokens: 64,
    responseMimeType: "application/json"
  });
});

test.each([
  ["invalid JSON", "not JSON"],
  ["a non-boolean allowed value", '{"allowed":"false"}']
])("fails closed when moderation returns %s", async (_description, text) => {
  mockGeminiResponse(text);

  await expect(
    moderateChatMessage(apiKey, "A harmless test message")
  ).rejects.toMatchObject({
    statusCode: 503,
    code: "AI_UNAVAILABLE"
  });
});

test("classifies provider HTTP errors without exposing response content", async () => {
  const diagnosticSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  const responseText = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 404,
    text: responseText
  });
  await expect(
    answerMatchQuestion(apiKey, "Question", {})
  ).rejects.toMatchObject({
    statusCode: 503,
    code: "AI_UNAVAILABLE"
  });
  expect(responseText).not.toHaveBeenCalled();
  expect(diagnosticSpy).toHaveBeenCalledTimes(1);
  expect(diagnosticSpy.mock.calls[0][0]).toContain(
    '{"category":"provider_http_error","status":404}'
  );
  expect(diagnosticSpy.mock.calls[0][0]).not.toContain(apiKey);
  expect(diagnosticSpy.mock.calls[0][0]).not.toContain("Question");
});

test("classifies network failures without exposing error details", async () => {
  const diagnosticSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  global.fetch = jest.fn().mockRejectedValue(
    new Error(`network unavailable ${apiKey}`)
  );
  await expect(
    answerMatchQuestion(apiKey, "Question", {})
  ).rejects.toMatchObject({
    statusCode: 503,
    code: "AI_UNAVAILABLE"
  });
  expect(diagnosticSpy).toHaveBeenCalledTimes(1);
  expect(diagnosticSpy.mock.calls[0][0]).toBe(
    '[gemini] {"category":"network_fetch_failure"}'
  );
  expect(diagnosticSpy.mock.calls[0][0]).not.toContain(apiKey);
  expect(diagnosticSpy.mock.calls[0][0]).not.toContain("Question");
});

test("classifies request and response timeouts safely", async () => {
  const diagnosticSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  global.fetch = jest.fn().mockRejectedValue(
    Object.assign(new Error("request timed out"), { name: "TimeoutError" })
  );
  await expect(
    answerMatchQuestion(apiKey, "Question", {})
  ).rejects.toMatchObject({
    statusCode: 504,
    code: "AI_TIMEOUT"
  });
  expect(diagnosticSpy).toHaveBeenLastCalledWith(
    '[gemini] {"category":"timeout_or_abort"}'
  );

  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    text: () =>
      Promise.reject(
        Object.assign(new Error("body timeout"), { name: "TimeoutError" })
      )
  });
  await expect(
    answerMatchQuestion(apiKey, "Question", {})
  ).rejects.toMatchObject({
    statusCode: 504,
    code: "AI_TIMEOUT"
  });
  expect(diagnosticSpy).toHaveBeenCalledTimes(2);
  expect(diagnosticSpy).toHaveBeenLastCalledWith(
    '[gemini] {"category":"timeout_or_abort"}'
  );
});
