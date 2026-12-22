import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./admin.orders.service.js";

export const list = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.listOrders(req.query);
  res.json({ success: true, data, pagination });
});

export const refund = asyncHandler(async (req, res) => {
  await service.refundOrder(req.params.id);
  res.json({ success: true, message: "Order refunded" });
});