import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyRole } from "../../middlewares/verifyRole.js";
import { getSellers, approve as approveSeller, reject as rejectSeller } from "./admin.sellers.controller.js";
import {
  getListings,
  approve as approveListing,
  reject as rejectListing,
  feature,
  unfeature,
  remove as removeListing,
} from "./admin.listings.controller.js";
import { getUsers, getOne, ban, unban, promote } from "./admin.users.controller.js";
import {
  list as listCategories,
  create as createCategory,
  update as updateCategory,
  remove as removeCategory,
} from "./admin.categories.controller.js";
import { list as listOrders, refund } from "./admin.orders.controller.js";

const router = Router();

// এই ফাইলের সব route শুধু admin-এর জন্য
router.use(verifyJWT, verifyRole("admin"));

// Users
router.get("/users", getUsers);
router.get("/users/:id", getOne);
router.patch("/users/:id/ban", ban);
router.patch("/users/:id/unban", unban);
router.patch("/users/:id/promote", promote);

// Sellers
router.get("/sellers", getSellers);
router.patch("/sellers/:userId/approve", approveSeller);
router.patch("/sellers/:userId/reject", rejectSeller);

// Listings
router.get("/listings", getListings);
router.patch("/listings/:id/approve", approveListing);
router.patch("/listings/:id/reject", rejectListing);
router.patch("/listings/:id/feature", feature);
router.patch("/listings/:id/unfeature", unfeature);
router.delete("/listings/:id", removeListing);

// Categories
router.get("/categories", listCategories);
router.post("/categories", createCategory);
router.patch("/categories/:id", updateCategory);
router.delete("/categories/:id", removeCategory);

// Orders
router.get("/orders", listOrders);
router.patch("/orders/:id/refund", refund);

export default router;