import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./reviews.service.js";

export const create = asyncHandler(async (req, res) => {
  const data = await service.createReview(req.user, req.body);
  res.status(201).json({ success: true, message: "Thanks for your review!", data });
});

export const getMine = asyncHandler(async (req, res) => {
  const data = await service.getMyReviews(req.user);
  res.json({ success: true, data });
});

export const getTestimonials = asyncHandler(async (req, res) => {
  const data = await service.getTestimonials(req.query.limit);
  res.json({ success: true, data });
});

export const getAll = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.listAllReviews(req.query);
  res.json({ success: true, data, pagination });
});

export const remove = asyncHandler(async (req, res) => {
  await service.removeReview(req.params.id);
  res.json({ success: true, message: "Review removed" });
});