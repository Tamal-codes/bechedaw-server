import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyApprovedSeller } from "../../middlewares/verifyApprovedSeller.js";
import { getListings, getFeatured, getListing } from "./listings.controller.js";
import { create, getMine, getMineById, update, remove } from "./listings.seller.controller.js";

const router = Router();

// Public
router.get("/", getListings);
router.get("/featured", getFeatured);

// Seller (শুধু approved seller) — অবশ্যই "/:id" এর আগে
router.get("/mine", verifyJWT, verifyApprovedSeller, getMine);
router.get("/mine/:id", verifyJWT, verifyApprovedSeller, getMineById);
router.post("/", verifyJWT, verifyApprovedSeller, create);
router.patch("/:id", verifyJWT, verifyApprovedSeller, update);
router.delete("/:id", verifyJWT, verifyApprovedSeller, remove);

// Public details (সবার শেষে)
router.get("/:id", getListing);

export default router;