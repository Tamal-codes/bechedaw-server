import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyRole } from "../../middlewares/verifyRole.js";
import { create, getMine, getTestimonials, getAll, remove } from "./reviews.controller.js";

const router = Router();

// Public (Home-এর testimonials)
router.get("/testimonials", getTestimonials);

// Buyer
router.post("/", verifyJWT, create);
router.get("/my", verifyJWT, getMine);

// Admin
router.get("/", verifyJWT, verifyRole("admin"), getAll);
router.delete("/:id", verifyJWT, verifyRole("admin"), remove);

export default router;