import { Router } from "express";
import categoriesRoutes from "../modules/categories/categories.routes.js";
import listingsRoutes from "../modules/listings/listings.routes.js";
import usersRoutes from "../modules/users/users.routes.js";
import sellerApplicationsRoutes from "../modules/sellerApplications/sellerApplications.routes.js";

const router = Router();

router.use("/categories", categoriesRoutes);
router.use("/listings", listingsRoutes);
router.use("/users", usersRoutes);
router.use("/seller-applications", sellerApplicationsRoutes);

export default router;