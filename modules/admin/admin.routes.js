import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { verifyRole } from "../../middlewares/verifyRole.js";
import { getSellers, approve, reject } from "./admin.sellers.controller.js";

const router = Router();

// এই ফাইলের সব route শুধু admin-এর জন্য
router.use(verifyJWT, verifyRole("admin"));

router.get("/sellers", getSellers);
router.patch("/sellers/:userId/approve", approve);
router.patch("/sellers/:userId/reject", reject);

export default router;