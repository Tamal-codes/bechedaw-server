import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./admin.categories.service.js";

export const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.listAll() });
});

export const create = asyncHandler(async (req, res) => {
  const data = await service.createCategory(req.body);
  res.status(201).json({ success: true, message: "Category created", data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await service.updateCategory(req.params.id, req.body);
  res.json({ success: true, message: "Category updated", data });
});

export const remove = asyncHandler(async (req, res) => {
  await service.deleteCategory(req.params.id);
  res.json({ success: true, message: "Category deleted" });
});