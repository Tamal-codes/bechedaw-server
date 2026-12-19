import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./users.service.js";

export const getMe = asyncHandler(async (req, res) => {
  const data = await service.getUserById(req.user.id);
  res.json({ success: true, data });
});