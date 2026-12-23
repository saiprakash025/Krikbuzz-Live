import readline from "node:readline";
import bcrypt from "bcryptjs";
import readEnvironment from "../config/env.js";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import User from "../models/User.js";
import { passwordByteLength } from "../validators/auth.validators.js";

function readLine(prompt) {
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: false
    });

    rl.question("", (answer) => {
      rl.close();
      resolve(answer);
    });
    rl.on("error", reject);
  });
}

function readHiddenPassword(prompt) {
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);

    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
      return reject(new Error("Secure hidden password input requires an interactive terminal"));
    }

    let password = "";
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");

    const finish = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("data", onData);
      process.stdout.write("\n");
    };

    const onData = (character) => {
      if (character === "\r" || character === "\n") {
        finish();
        resolve(password);
      } else if (character === "\u0003") {
        finish();
        reject(new Error("Admin bootstrap cancelled"));
      } else if (character === "\u007F" || character === "\b") {
        password = password.slice(0, -1);
      } else {
        password += character;
      }
    };

    process.stdin.on("data", onData);
  });
}

async function bootstrapAdmin() {
  const config = readEnvironment();

  if (
    config.nodeEnv === "production" &&
    process.env.ADMIN_BOOTSTRAP_CONFIRMATION !== "CONFIRM_ONE_TIME_ADMIN_BOOTSTRAP"
  ) {
    throw new Error("Production bootstrap confirmation is required");
  }

  await connectDatabase(config.mongoUri);

  const existingAdmin = await User.findOne({ role: "admin" }).select("_id");
  if (existingAdmin) {
    throw new Error("Admin bootstrap refused: an administrator already exists");
  }

  const name = await readLine("Admin name: ");
  const email = await readLine("Admin email: ");
  const password = await readHiddenPassword("Admin password: ");

  if (name.trim().length < 2 || name.trim().length > 80) {
    throw new Error("Invalid admin name");
  }
  if (!email.trim().match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
    throw new Error("Invalid admin email");
  }
  if (password.length < 8 || password.length > 72 || !passwordByteLength(password)) {
    throw new Error("Invalid admin password");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash,
    role: "admin"
  });

  console.log(`Administrator account created for ${email.trim().toLowerCase()}`);
}

bootstrapAdmin()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Admin bootstrap failed");
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
