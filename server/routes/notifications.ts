import express from "express";
import { storage } from "../storage";
import { parseIdParam } from "./params";

const router = express.Router();

// --- 1. GET: Pending (unread) notifications ---
router.get("/", async (_req, res) => {
  try {
    const rows = await storage.getPendingNotifications();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 2. PATCH: Mark a single notification as read ---
router.patch("/:id/read", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid notification id." });
    const notification = await storage.markNotificationRead(id);
    if (!notification) return res.status(404).json({ error: "Notification not found." });
    res.json(notification);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
