import { Router } from "express";
import { getListings, getFeatured, getListing } from "./listings.controller.js";

const router = Router();

router.get("/", getListings);
router.get("/featured", getFeatured); // অবশ্যই "/:id" এর আগে
router.get("/:id", getListing);

export default router;
