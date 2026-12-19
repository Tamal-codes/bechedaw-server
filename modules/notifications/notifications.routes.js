import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { getNotifications, readOne, readAll } from "./notifications.controller.js";

const router = Router();

router.get("/", verifyJWT, getNotifications);
router.patch("/read-all", verifyJWT, readAll); // অবশ্যই "/:id/read" এর আগে
router.patch("/:id/read", verifyJWT, readOne);

export default router;