import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./stats.service.js";

export const user = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.userStats(req.user) });
});

export const seller = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.sellerStats(req.user) });
});

export const admin = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.adminStats() });
});