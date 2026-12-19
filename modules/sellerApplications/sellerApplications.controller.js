import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./sellerApplications.service.js";

export const apply = asyncHandler(async (req, res) => {
  const data = await service.createApplication(req.user, req.body);
  res.status(201).json({
    success: true,
    message: "Application submitted. We will review it soon.",
    data,
  });
});

export const getMine = asyncHandler(async (req, res) => {
  const data = await service.getMyApplication(req.user);
  res.json({ success: true, data });
});