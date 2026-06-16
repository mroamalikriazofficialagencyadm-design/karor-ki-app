import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { startPatrolBot }    from "./lib/moderation.js";
import { startLinkPatrol }   from "./lib/link-patrol.js";
import { startDiscoveryBot } from "./lib/sports-discovery.js";
import { cdnHeaders }        from "./middleware/cdn-headers.js";
import { startContentRobot } from "./lib/content-robot.js";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// CDN-compatible cache headers on all GET responses (ETag, Cache-Control, SWR)
app.use(cdnHeaders());

app.use("/api", router);

// Start the AI moderation patrol bot on server init
startPatrolBot();

// Start the 24/7 self-healing link patrol + sports discovery bots
startLinkPatrol();
startDiscoveryBot();

// Start the autonomous content management robot
// (fetches IPTV channels + Archive.org movies, validates all links every 30min)
startContentRobot();

export default app;
