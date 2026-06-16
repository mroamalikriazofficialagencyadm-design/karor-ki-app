import { Router, type IRouter } from "express";
import healthRouter     from "./health.js";
import regionRouter     from "./region.js";
import categoriesRouter from "./categories.js";
import videosRouter     from "./videos.js";
import ugcRouter        from "./ugc.js";
import sportsRouter     from "./sports.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(regionRouter);
router.use(categoriesRouter);
router.use(videosRouter);
router.use(ugcRouter);
router.use(sportsRouter);

export default router;
