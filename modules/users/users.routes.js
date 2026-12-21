import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { getMe, updateMe, getWishlist, toggleWishlist } from "./users.controller.js";

const router = Router();

router.get("/me", verifyJWT, getMe);
router.patch("/me", verifyJWT, updateMe);
router.get("/me/wishlist", verifyJWT, getWishlist);
router.patch("/wishlist/:listingId", verifyJWT, toggleWishlist);

export default router;