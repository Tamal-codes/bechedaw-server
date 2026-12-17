import { Router } from "express";
import categoriesRoutes from "../modules/categories/categories.routes.js";
import listingsRoutes from "../modules/listings/listings.routes.js";

const router = Router();

router.use("/categories", categoriesRoutes);
router.use("/listings", listingsRoutes);

export default router;