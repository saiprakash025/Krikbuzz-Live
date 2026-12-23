import { z } from "zod";

export function passwordByteLength(password) {
  return Buffer.byteLength(password, "utf8") <= 72;
}

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long")
    .refine(passwordByteLength, "Password must not exceed 72 UTF-8 bytes"),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80, "Name is too long")
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email"),
  password: z.string().min(1, "Password is required")
}).strict();
