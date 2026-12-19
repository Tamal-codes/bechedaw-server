import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./listings.seller.service.js";

export const create = asyncHandler(async (req, res) => {
  const data = await service.createListing(req.user, req.body);
  res.status(201).json({
    success: true,
    message: "Listing submitted. It will appear after admin approval.",
    data,
  });
});

export const getMine = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.getMyListings(req.user, req.query);
  res.json({ success: true, data, pagination });
});

export const getMineById = asyncHandler(async (req, res) => {
  const data = await service.getMyListingById(req.user, req.params.id);
  res.json({ success: true, data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await service.updateListing(req.user, req.params.id, req.body);
  res.json({ success: true, message: "Listing updated", data });
});

export const remove = asyncHandler(async (req, res) => {
  const { archived } = await service.deleteListing(req.user, req.params.id);
  res.json({
    success: true,
    message: archived
      ? "Listing removed. Existing order records were kept."
      : "Listing deleted",
  });
});