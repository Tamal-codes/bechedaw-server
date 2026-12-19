import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./notifications.service.js";

export const getNotifications = asyncHandler(async (req, res) => {
  const { data, unreadCount } = await service.getMyNotifications(req.user);
  res.json({ success: true, data, unreadCount });
});

export const readOne = asyncHandler(async (req, res) => {
  await service.markOneRead(req.user, req.params.id);
  res.json({ success: true, message: "Marked as read" });
});

export const readAll = asyncHandler(async (req, res) => {
  await service.markAllRead(req.user);
  res.json({ success: true, message: "All notifications marked as read" });
});