import { Router } from "express";
import { rateLimit } from "../../middlewares/rateLimit.js";
import { chat } from "./ai.controller.js";

const router = Router();

// সবার জন্য খোলা, তবে মিনিটে ১২টার বেশি বার্তা নয়
router.post(
  "/chat",
  rateLimit({
    windowMs: 60 * 1000,
    max: 12,
    message: "You are sending messages too fast. Please wait a minute and try again.",
  }),
  chat,
);

export default router;