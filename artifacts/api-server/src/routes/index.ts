import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import regionRouter from "./region.js";
import categoriesRouter from "./categories.js";
import videosRouter from "./videos.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(regionRouter);
router.use(categoriesRouter);
router.use(videosRouter);

export default router;
