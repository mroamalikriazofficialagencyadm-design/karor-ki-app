import { Router, type IRouter } from "express";
import healthRouter     from "./health.js";
import regionRouter     from "./region.js";
import categoriesRouter from "./categories.js";
import videosRouter     from "./videos.js";
import ugcRouter        from "./ugc.js";
import sportsRouter     from "./sports.js";
import supportRouter    from "./support.js";
import contentRouter    from "./content.js";
import shoppingRouter   from "./shopping.js";
import booksRouter      from "./books.js";
import tradingRouter       from "./trading.js";
import subscriptionsRouter from "./subscriptions.js";
import malikChatRouter     from "./malik-chat.js";
import mediaRouter          from "./media.js";
import botsRouter           from "./bots.js";
import authRouter           from "./auth.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(regionRouter);
router.use(categoriesRouter);
router.use(videosRouter);
router.use(ugcRouter);
router.use(sportsRouter);
router.use(supportRouter);
router.use(contentRouter);
router.use(shoppingRouter);
router.use(booksRouter);
router.use(tradingRouter);
router.use(subscriptionsRouter);
router.use(malikChatRouter);
router.use(mediaRouter);
router.use(botsRouter);
router.use(authRouter);

export default router;
