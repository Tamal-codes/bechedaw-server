import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./listings.service.js";

export const getListings = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.searchListings(req.query);
  res.json({ success: true, data, pagination });
});

export const getFeatured = asyncHandler(async (req, res) => {
  const data = await service.getFeaturedListings(req.query.limit);
  res.json({ success: true, data });
});

export const getListing = asyncHandler(async (req, res) => {
  const data = await service.getListingById(req.params.id);
  res.json({ success: true, data });
});