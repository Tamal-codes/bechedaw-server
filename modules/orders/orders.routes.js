import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyApprovedSeller } from "../../middlewares/verifyApprovedSeller.js";
import { getMine, getSales, getOne, ship, deliver, cancel } from "./orders.controller.js";

const router = Router();

router.use(verifyJWT);

// অবশ্যই "/:id" এর আগে
router.get("/my", getMine);
router.get("/sales", verifyApprovedSeller, getSales);

router.get("/:id", getOne);
router.patch("/:id/ship", verifyApprovedSeller, ship);
router.patch("/:id/deliver", deliver);
router.patch("/:id/cancel", cancel);

export default router;