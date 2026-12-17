import { Router } from "express";
import categoriesRoutes from "../modules/categories/categories.routes.js";

const router = Router();

router.use("/categories", categoriesRoutes);

export default router;
