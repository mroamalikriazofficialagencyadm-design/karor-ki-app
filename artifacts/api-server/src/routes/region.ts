import { Router } from "express";
import { detectRegionFromIp } from "../lib/geo.js";

const router = Router();

router.get("/region", async (req, res) => {
  try {
    const forwarded = req.headers["x-forwarded-for"];
    const ip = typeof forwarded === "string"
      ? forwarded.split(",")[0].trim()
      : req.socket?.remoteAddress || "";

    const region = await detectRegionFromIp(ip);
    res.json(region);
  } catch (err) {
    req.log.error({ err }, "Failed to detect region");
    res.status(500).json({ error: "Region detection failed" });
  }
});

export default router;
