import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./orders.service.js";

export const getMine = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.getMyOrders(req.user, req.query);
  res.json({ success: true, data, pagination });
});

export const getSales = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.getSales(req.user, req.query);
  res.json({ success: true, data, pagination });
});

export const getOne = asyncHandler(async (req, res) => {
  const data = await service.getOrderDetails(req.user, req.params.id);
  res.json({ success: true, data });
});

export const ship = asyncHandler(async (req, res) => {
  await service.markShipped(req.user, req.params.id);
  res.json({ success: true, message: "Order marked as shipped" });
});

export const deliver = asyncHandler(async (req, res) => {
  await service.markDelivered(req.user, req.params.id);
  res.json({ success: true, message: "Order marked as delivered" });
});

export const cancel = asyncHandler(async (req, res) => {
  await service.cancelOrder(req.user, req.params.id);
  res.json({ success: true, message: "Order cancelled" });
});