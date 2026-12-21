import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyRole } from "../../middlewares/verifyRole.js";
import { verifyApprovedSeller } from "../../middlewares/verifyApprovedSeller.js";
import { user, seller, admin } from "./stats.controller.js";

const router = Router();

router.get("/user", verifyJWT, user);
router.get("/seller", verifyJWT, verifyApprovedSeller, seller);
router.get("/admin", verifyJWT, verifyRole("admin"), admin);

export default router;