import { Router } from "express";
import { signup, login } from "../controllers/auth.controller.js";
import validate from "../middleware/validate.middleware.js";
import { signupSchema, loginSchema } from "../validators/auth.validators.js";
import { signupLimiter, loginLimiter } from "../middleware/rateLimit.middleware.js";

const router = Router();

router.post("/signup", signupLimiter, validate(signupSchema), signup);
router.post("/login", loginLimiter, validate(loginSchema), login);

export default router;
