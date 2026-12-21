import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./ai.service.js";

export const chat = asyncHandler(async (req, res) => {
  const { reply, listings } = await service.chat(req.body?.messages);
  res.json({ success: true, reply, listings });
});