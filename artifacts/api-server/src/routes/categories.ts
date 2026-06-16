import { Router } from "express";
import { getCategories } from "../lib/youtube.js";

const router = Router();

router.get("/categories", async (req, res) => {
  try {
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const hl = typeof req.query.hl === "string" ? req.query.hl : "en";

    const categories = await getCategories(regionCode, hl);
    res.json(categories);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch categories");
    res.status(500).json({ error: "Failed to fetch categories" });
  }
});

export default router;
