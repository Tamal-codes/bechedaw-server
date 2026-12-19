import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./admin.sellers.service.js";

export const getSellers = asyncHandler(async (req, res) => {
  const data = await service.listSellers({ status: req.query.status });
  res.json({ success: true, data });
});

export const approve = asyncHandler(async (req, res) => {
  await service.approveSeller(req.user, req.params.userId);
  res.json({ success: true, message: "Seller approved" });
});

export const reject = asyncHandler(async (req, res) => {
  await service.rejectSeller(req.user, req.params.userId, req.body?.reason);
  res.json({ success: true, message: "Seller rejected" });
});