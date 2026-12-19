import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { getMe } from "./users.controller.js";

const router = Router();

router.get("/me", verifyJWT, getMe);

export default router;