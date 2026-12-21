import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./admin.users.service.js";

export const getUsers = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.listUsers(req.query);
  res.json({ success: true, data, pagination });
});

export const getOne = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getUserDetails(req.params.id) });
});

export const ban = asyncHandler(async (req, res) => {
  await service.setBanned(req.user, req.params.id, true);
  res.json({ success: true, message: "User banned" });
});

export const unban = asyncHandler(async (req, res) => {
  await service.setBanned(req.user, req.params.id, false);
  res.json({ success: true, message: "User unbanned" });
});

export const promote = asyncHandler(async (req, res) => {
  await service.promoteToSeller(req.user, req.params.id);
  res.json({ success: true, message: "User promoted to seller" });
});