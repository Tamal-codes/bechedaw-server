import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { apply, getMine } from "./sellerApplications.controller.js";

const router = Router();

router.post("/", verifyJWT, apply);
router.get("/me", verifyJWT, getMine);

export default router;