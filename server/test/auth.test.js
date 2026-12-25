import request from "supertest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import User from "../src/models/User.js";
import authenticate from "../src/middleware/auth.middleware.js";
import authorize from "../src/middleware/authorize.middleware.js";
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase
} from "./setup.js";

const config = {
  nodeEnv: "test",
  jwtSecret: "test-only-jwt-secret",
  jwtExpiresIn: "1h"
};

const app = createApp(config);

app.get("/api/test/fan", authenticate, authorize("fan", "admin"), (_request, response) => {
  response.json({ status: "authorized" });
});

app.get("/api/test/admin", authenticate, authorize("admin"), (_request, response) => {
  response.json({ status: "authorized" });
});

beforeAll(async () => {
  await startTestDatabase();
}, 45000);

afterEach(clearTestDatabase, 15000);

afterAll(stopTestDatabase, 16000);

describe("authentication", () => {
  test("health endpoint remains exact", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  test("signup creates a fan and never returns passwordHash", async () => {
    const response = await request(app).post("/api/auth/signup").send({
      name: "Test Fan",
      email: "FAN@example.com",
      password: "safe-password"
    });

    expect(response.status).toBe(201);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user.role).toBe("fan");
    expect(response.body.user.email).toBe("fan@example.com");
    expect(response.body).not.toHaveProperty("password");
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");

    const stored = await User.findOne({ email: "fan@example.com" }).select("+passwordHash");
    expect(stored.passwordHash).not.toBe("safe-password");
    expect(await bcrypt.compare("safe-password", stored.passwordHash)).toBe(true);
  });

  test("duplicate normalized email is rejected", async () => {
    await request(app).post("/api/auth/signup").send({
      name: "Test Fan",
      email: "Fan@example.com",
      password: "safe-password"
    });

    const response = await request(app).post("/api/auth/signup").send({
      name: "Another Fan",
      email: " fan@EXAMPLE.com ",
      password: "another-password"
    });

    expect(response.status).toBe(409);
  });

  test("signup rejects role escalation and invalid input", async () => {
    const roleResponse = await request(app).post("/api/auth/signup").send({
      name: "Test Fan",
      email: "new@example.com",
      password: "safe-password",
      role: "admin"
    });
    expect(roleResponse.status).toBe(400);

    const invalidResponse = await request(app).post("/api/auth/signup").send({
      name: "",
      email: "invalid",
      password: "short"
    });
    expect(invalidResponse.status).toBe(400);

    const byteResponse = await request(app).post("/api/auth/signup").send({
      name: "Unicode Fan",
      email: "unicode@example.com",
      password: "é".repeat(37)
    });
    expect(byteResponse.status).toBe(400);
  });

  test("login succeeds and returns the public user", async () => {
    await request(app).post("/api/auth/signup").send({
      name: "Test Fan",
      email: "login@example.com",
      password: "safe-password"
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "login@example.com",
      password: "safe-password"
    });

    expect(response.status).toBe(200);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user.email).toBe("login@example.com");
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
  });

  test("unknown email and incorrect password are generic 401 errors", async () => {
    await request(app).post("/api/auth/signup").send({
      name: "Test Fan",
      email: "known@example.com",
      password: "safe-password"
    });

    const unknown = await request(app).post("/api/auth/login").send({
      email: "unknown@example.com",
      password: "safe-password"
    });
    const wrongPassword = await request(app).post("/api/auth/login").send({
      email: "known@example.com",
      password: "wrong-password"
    });

    expect(unknown.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrongPassword.body.error.message);
  });

  test("missing, malformed, invalid, and expired JWT cases are rejected", async () => {
    const missing = await request(app).get("/api/test/fan");
    expect(missing.status).toBe(401);

    const malformed = await request(app)
      .get("/api/test/fan")
      .set("Authorization", "Token abc");
    expect(malformed.status).toBe(401);

    const invalid = await request(app)
      .get("/api/test/fan")
      .set("Authorization", "Bearer invalid.token.value");
    expect(invalid.status).toBe(401);

    const expiredToken = jwt.sign({ role: "fan" }, config.jwtSecret, {
      subject: "expired-user",
      expiresIn: -1,
      algorithm: "HS256"
    });
    const expired = await request(app)
      .get("/api/test/fan")
      .set("Authorization", `Bearer ${expiredToken}`);
    expect(expired.status).toBe(401);
  });

  test("fan and admin authorization use database roles", async () => {
    const passwordHash = await bcrypt.hash("safe-password", 12);
    const fan = await User.create({
      name: "Fan User",
      email: "fan-role@example.com",
      passwordHash,
      role: "fan"
    });
    const admin = await User.create({
      name: "Admin User",
      email: "admin-role@example.com",
      passwordHash,
      role: "admin"
    });

    const staleAdminClaim = jwt.sign({ role: "admin" }, config.jwtSecret, {
      subject: fan.id,
      expiresIn: "1h",
      algorithm: "HS256"
    });
    const fanWithStaleClaim = await request(app)
      .get("/api/test/admin")
      .set("Authorization", `Bearer ${staleAdminClaim}`);
    expect(fanWithStaleClaim.status).toBe(403);

    const adminToken = jwt.sign({ role: "fan" }, config.jwtSecret, {
      subject: admin.id,
      expiresIn: "1h",
      algorithm: "HS256"
    });
    const realAdmin = await request(app)
      .get("/api/test/admin")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(realAdmin.status).toBe(200);

    const fanToken = jwt.sign({ role: "fan" }, config.jwtSecret, {
      subject: fan.id,
      expiresIn: "1h",
      algorithm: "HS256"
    });
    const realFan = await request(app)
      .get("/api/test/fan")
      .set("Authorization", `Bearer ${fanToken}`);
    expect(realFan.status).toBe(200);
  });

  test("malformed JSON is returned as a consistent 400 error", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("MALFORMED_JSON");
  });
});
