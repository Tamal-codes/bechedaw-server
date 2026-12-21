import { Router } from "express";
import categoriesRoutes from "../modules/categories/categories.routes.js";
import listingsRoutes from "../modules/listings/listings.routes.js";
import usersRoutes from "../modules/users/users.routes.js";
import sellerApplicationsRoutes from "../modules/sellerApplications/sellerApplications.routes.js";
import notificationsRoutes from "../modules/notifications/notifications.routes.js";
import adminRoutes from "../modules/admin/admin.routes.js";
import ordersRoutes from "../modules/orders/orders.routes.js";
import paymentsRoutes from "../modules/payments/payments.routes.js";
import reviewsRoutes from "../modules/reviews/reviews.routes.js";
import aiRoutes from "../modules/ai/ai.routes.js";
import statsRoutes from "../modules/stats/stats.routes.js";

const router = Router();

router.use("/categories", categoriesRoutes);
router.use("/listings", listingsRoutes);
router.use("/users", usersRoutes);
router.use("/seller-applications", sellerApplicationsRoutes);
router.use("/notifications", notificationsRoutes);
router.use("/admin", adminRoutes);
router.use("/orders", ordersRoutes);
router.use("/payments", paymentsRoutes);
router.use("/reviews", reviewsRoutes);
router.use("/ai", aiRoutes);
router.use("/stats", statsRoutes);

export default router;