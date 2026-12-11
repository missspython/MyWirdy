import { Router, type IRouter } from "express";
import healthRouter from "./health";
import quranFoundationRouter from "./quran-foundation";

const router: IRouter = Router();

router.use(healthRouter);
router.use(quranFoundationRouter);

export default router;
