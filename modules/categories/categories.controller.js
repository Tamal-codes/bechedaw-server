import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./categories.service.js";

export const getCategories = asyncHandler(async (req, res) => {
  const data = await service.getActiveCategories();
  res.json({ success: true, data });
});