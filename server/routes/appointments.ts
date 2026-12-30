import express from "express";
import { storage } from "../storage";
import { parseIdParam } from "./params";

const router = express.Router();

// --- 1. GET: List appointments (upcoming first) ---
router.get("/", async (_req, res) => {
  try {
    const rows = await storage.getAppointments();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 2. POST: Book an appointment ---
router.post("/", async (req, res) => {
  try {
    const body = req.body;

    if (!body?.ownerName || !body?.reason) {
      return res.status(400).json({ error: "ownerName and reason are required." });
    }
    if (!body?.appointmentDate) {
      return res.status(400).json({ error: "appointmentDate is required." });
    }

    const appointmentDate = new Date(body.appointmentDate);
    if (isNaN(appointmentDate.getTime())) {
      return res.status(400).json({ error: "appointmentDate must be a valid date." });
    }

    const newAppointment = await storage.createAppointment({
      ownerName: body.ownerName,
      reason: body.reason,
      animalId: body.animalId ? parseInt(body.animalId) : null,
      status: body.status || "scheduled",
      appointmentDate,
    });

    res.status(201).json(newAppointment);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 3. PATCH: Update appointment status (scheduled / completed / cancelled / no-show) ---
router.patch("/:id/status", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid appointment id." });
    const { status } = req.body;
    if (!status) return res.status(400).json({ error: "status is required." });

    const appointment = await storage.updateAppointmentStatus(id, status);
    if (!appointment) return res.status(404).json({ error: "Appointment not found." });
    res.json(appointment);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
