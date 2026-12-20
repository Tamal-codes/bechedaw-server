import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyRole } from "../../middlewares/verifyRole.js";
import { verifyApprovedSeller } from "../../middlewares/verifyApprovedSeller.js";
import {
  checkout,
  callback,
  cancel,
  buyerHistory,
  sellerHistory,
  adminHistory,
} from "./payments.controller.js";

const router = Router();

// Stripe থেকে আসা redirect, এখানে login token থাকে না, তাই verifyJWT নেই
// (নিরাপত্তা আসে Stripe-কে সরাসরি জিজ্ঞেস করে যাচাই করা থেকে)
router.get("/callback", callback);
router.get("/cancel", cancel);

router.post("/checkout", verifyJWT, checkout);
router.get("/my", verifyJWT, buyerHistory);
router.get("/sales", verifyJWT, verifyApprovedSeller, sellerHistory);
router.get("/all", verifyJWT, verifyRole("admin"), adminHistory);

export default router;