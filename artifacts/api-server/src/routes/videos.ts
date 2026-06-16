import { Router } from "express";
import {
  getVideoFeed,
  getTrendingVideos,
  searchVideos,
  getVideoById,
  getRelatedVideos,
} from "../lib/youtube.js";

const router = Router();

router.get("/videos/feed", async (req, res) => {
  try {
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const feedType = typeof req.query.feedType === "string" ? req.query.feedType : "trending";
    const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken : undefined;
    const hl = typeof req.query.hl === "string" ? req.query.hl : "en";

    const feed = await getVideoFeed(regionCode, categoryId, feedType, pageToken, hl);
    res.json(feed);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch video feed");
    res.status(500).json({ error: "Failed to fetch video feed" });
  }
});

router.get("/videos/trending", async (req, res) => {
  try {
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const maxResults = typeof req.query.maxResults === "string" ? parseInt(req.query.maxResults, 10) : 20;

    const feed = await getTrendingVideos(regionCode, categoryId, maxResults);
    res.json(feed);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch trending videos");
    res.status(500).json({ error: "Failed to fetch trending videos" });
  }
});

router.get("/videos/related", async (req, res) => {
  try {
    const videoId = typeof req.query.videoId === "string" ? req.query.videoId : null;
    if (!videoId) {
      res.status(400).json({ error: "videoId is required" });
      return;
    }
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const maxResults = typeof req.query.maxResults === "string" ? parseInt(req.query.maxResults, 10) : 10;

    const feed = await getRelatedVideos(videoId, regionCode, maxResults);
    res.json(feed);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch related videos");
    res.status(500).json({ error: "Failed to fetch related videos" });
  }
});

router.get("/videos/search", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    if (!q) {
      res.status(400).json({ error: "q (search query) is required" });
      return;
    }
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const feedType = typeof req.query.feedType === "string" ? req.query.feedType : "any";
    const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken : undefined;
    const hl = typeof req.query.hl === "string" ? req.query.hl : "en";

    const results = await searchVideos(q, regionCode, feedType, pageToken, hl);
    res.json(results);
  } catch (err) {
    req.log.error({ err }, "Failed to search videos");
    res.status(500).json({ error: "Failed to search videos" });
  }
});

router.get("/videos/:videoId", async (req, res) => {
  try {
    const { videoId } = req.params;
    const video = await getVideoById(videoId);
    if (!video) {
      res.status(404).json({ error: "Video not found or blocked by safety filter" });
      return;
    }
    res.json(video);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch video");
    res.status(500).json({ error: "Failed to fetch video" });
  }
});

export default router;
