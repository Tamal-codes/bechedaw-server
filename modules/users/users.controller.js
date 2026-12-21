import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./users.service.js";

export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getUserById(req.user.id) });
});

export const updateMe = asyncHandler(async (req, res) => {
  const data = await service.updateProfile(req.user, req.body);
  res.json({ success: true, message: "Profile updated", data });
});

export const getWishlist = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getWishlist(req.user) });
});

export const toggleWishlist = asyncHandler(async (req, res) => {
  const data = await service.toggleWishlist(req.user, req.params.listingId);
  res.json({
    success: true,
    message: data.wishlisted ? "Saved to wishlist" : "Removed from wishlist",
    data,
  });
});