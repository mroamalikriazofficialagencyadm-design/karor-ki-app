/**
 * Books / Education API Routes — /books/*
 *
 * GET /books/categories      — list of all education categories
 * GET /books/featured        — curated featured books (most-downloaded Gutenberg classics)
 * GET /books/search          — search across Open Library + Gutenberg + Google Books
 * GET /books/read/:gutId     — get Gutenberg reading URL for in-app reader
 *
 * Policy:
 *   All content served via official public APIs.
 *   Only Project Gutenberg books (public domain, pre-1928) are readable in-app.
 *   Modern copyrighted books show Amazon affiliate "Buy" link only.
 */
import { Router } from "express";
import {
  BOOK_CATEGORIES, searchAllBooks, getFeaturedBooks,
} from "../lib/books-api.js";
import { logger } from "../lib/logger.js";

const router = Router();

// ── GET /books/categories ─────────────────────────────────────────────────────
router.get("/books/categories", (_req, res) => {
  res.json({
    categories: BOOK_CATEGORIES.filter(c => c.id !== "all"),
    total:      BOOK_CATEGORIES.length - 1,
  });
});

// ── GET /books/featured ───────────────────────────────────────────────────────
router.get("/books/featured", async (req, res) => {
  const limit = Math.min(parseInt(String(req.query.limit ?? "20"), 10), 40);

  try {
    const books = await getFeaturedBooks(limit);
    res.json({
      books,
      total:      books.length,
      source:     "Project Gutenberg (public domain, 70,000+ e-books)",
      policy:     "100% copyright-free · AdMob safe · No pirated content",
    });
  } catch (err) {
    logger.error({ err }, "books/featured failed");
    res.status(500).json({ error: "Failed to fetch featured books" });
  }
});

// ── GET /books/search ─────────────────────────────────────────────────────────
router.get("/books/search", async (req, res) => {
  const query    = typeof req.query.q        === "string" ? req.query.q.trim()   : "";
  const category = typeof req.query.category === "string" ? req.query.category   : "all";
  const limit    = Math.min(parseInt(String(req.query.limit ?? "30"), 10), 60);

  if (!query && category === "all") {
    // Return featured when no query/category supplied
    const books = await getFeaturedBooks(limit);
    res.json({ books, total: books.length, query: "", category: "all" });
    return;
  }

  try {
    const books = await searchAllBooks(
      query,
      category !== "all" ? category : undefined,
      limit,
    );

    res.json({
      books,
      total:    books.length,
      query,
      category,
      sources:  ["Project Gutenberg", "Open Library", "Google Books"],
      policy:   "All books sourced from official APIs. Only public-domain books readable in-app.",
    });
  } catch (err) {
    logger.error({ err }, "books/search failed");
    res.status(500).json({ error: "Failed to search books" });
  }
});

// ── GET /books/read/:gutId ────────────────────────────────────────────────────
// Returns the Gutenberg read URL so the frontend can open it in an iframe.
// Only Gutenberg books (public domain) support in-app reading.
router.get("/books/read/:gutId", async (req, res) => {
  const gutId = parseInt(req.params.gutId, 10);
  if (isNaN(gutId) || gutId < 1) {
    res.status(400).json({ error: "Invalid Gutenberg book ID" });
    return;
  }

  // Build the Gutenberg HTML reader URL
  // Pattern: https://www.gutenberg.org/cache/epub/{id}/pg{id}-images.html
  // Fallback: https://www.gutenberg.org/ebooks/{id}.html.utf8
  const readUrls = [
    `https://www.gutenberg.org/cache/epub/${gutId}/pg${gutId}-images.html`,
    `https://www.gutenberg.org/ebooks/${gutId}`,
  ];

  logger.info({ gutId }, "books/read: in-app reader requested");

  res.json({
    gutId,
    readUrl:    readUrls[0],
    fallbackUrl: readUrls[1],
    policy:     "Public domain content from Project Gutenberg. Copyright expired pre-1928.",
    disclaimer: "This book is in the public domain. Available free via gutenberg.org.",
  });
});

export default router;
