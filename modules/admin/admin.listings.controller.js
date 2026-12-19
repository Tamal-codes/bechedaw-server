import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./admin.listings.service.js";

export const getListings = asyncHandler(async (req, res) => {
  const { data, pagination } = await service.listAllListings(req.query);
  res.json({ success: true, data, pagination });
});

export const approve = asyncHandler(async (req, res) => {
  await service.approveListing(req.params.id);
  res.json({ success: true, message: "Listing approved" });
});

export const reject = asyncHandler(async (req, res) => {
  await service.rejectListing(req.params.id, req.body?.reason);
  res.json({ success: true, message: "Listing rejected" });
});

export const feature = asyncHandler(async (req, res) => {
  await service.setFeatured(req.params.id, true);
  res.json({ success: true, message: "Listing featured" });
});

export const unfeature = asyncHandler(async (req, res) => {
  await service.setFeatured(req.params.id, false);
  res.json({ success: true, message: "Listing unfeatured" });
});

export const remove = asyncHandler(async (req, res) => {
  await service.removeListing(req.params.id);
  res.json({ success: true, message: "Listing removed" });
});