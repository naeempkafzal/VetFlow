import express from "express";
import { storage } from "../storage";
import { parseIdParam } from "./params";

const router = express.Router();
const APPOINTMENT_STATUSES = ["scheduled", "completed", "cancelled", "no-show"] as const;

/**
 * Appointments for a single operator.
 *
 * GET    /api/appointments?date=YYYY-MM-DD - list (optionally one day)
 * POST   /api/appointments - book { ownerName, reason, appointmentDate,
 *        animalId?, visitMode? ('CLINIC'|'HOME_VISIT'), durationMinutes?, force? }
 *        Returns 409 CONFLICT with the overlapping bookings unless force=true.
 * PATCH  /api/appointments/:id/status
 */

router.get("/", async (req, res) => {
  try {
    let rows = await storage.getAppointments();
    if (req.query.date) {
      const day = String(req.query.date);
      rows = rows.filter((a) => new Date(a.appointmentDate).toISOString().startsWith(day));
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/", async (req, res) => {
  try {
    const body = req.body ?? {};

    if (!body?.ownerName || !body?.reason) {
      return res.status(400).json({ error: "ownerName and reason are required." });
    }
    if (!body?.appointmentDate) {
      return res.status(400).json({ error: "appointmentDate is required." });
    }
    if (body.force != null && typeof body.force !== "boolean") {
      return res.status(400).json({ error: "force must be a boolean." });
    }
    if (body.status != null && !APPOINTMENT_STATUSES.includes(body.status)) {
      return res.status(400).json({ error: "Unsupported appointment status." });
    }
    const animalId = body.animalId == null ? null : Number(body.animalId);
    if (body.animalId != null && (!Number.isSafeInteger(animalId) || animalId! <= 0)) {
      return res.status(400).json({ error: "animalId must be a positive integer." });
    }

    const appointmentDate = new Date(body.appointmentDate);
    if (isNaN(appointmentDate.getTime())) {
      return res.status(400).json({ error: "appointmentDate must be a valid date." });
    }

    const durationMinutes = Number.parseInt(body.durationMinutes, 10);
    const duration =
      Number.isFinite(durationMinutes) && durationMinutes >= 5 && durationMinutes <= 480
        ? durationMinutes
        : 30;
    const visitMode = body.visitMode === "HOME_VISIT" ? "HOME_VISIT" : "CLINIC";

    // --- conflict check (solo operator: every booking shares the same diary) ---
    if (body.force !== true) {
      const scheduled = (await storage.getAppointments()).filter((a) => a.status === "scheduled");
      const start = appointmentDate.getTime();
      const end = start + duration * 60 * 1000;
      const conflicts = scheduled.filter((a) => {
        const otherStart = new Date(a.appointmentDate).getTime();
        const otherEnd = otherStart + (a.durationMinutes ?? 30) * 60 * 1000;
        return otherStart < end && start < otherEnd;
      });
      if (conflicts.length > 0) {
        return res.status(409).json({
          error: `This slot overlaps ${conflicts.length} other scheduled appointment${conflicts.length > 1 ? "s" : ""}.`,
          conflicts: conflicts.map((a) => ({
            id: a.id,
            ownerName: a.ownerName,
            reason: a.reason,
            appointmentDate: a.appointmentDate,
            durationMinutes: a.durationMinutes,
            visitMode: a.visitMode,
          })),
        });
      }
    }

    const newAppointment = await storage.createAppointment({
      ownerName: body.ownerName,
      reason: body.reason,
      animalId,
      status: body.status || "scheduled",
      appointmentDate,
      visitMode,
      durationMinutes: duration,
    });

    res.status(201).json(newAppointment);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- PATCH: Update appointment status (scheduled / completed / cancelled / no-show) ---
router.patch("/:id/status", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid appointment id." });
    const { status } = req.body;
    if (!APPOINTMENT_STATUSES.includes(status)) return res.status(400).json({ error: "Unsupported appointment status." });

    const appointment = await storage.updateAppointmentStatus(id, status);
    if (!appointment) return res.status(404).json({ error: "Appointment not found." });
    res.json(appointment);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
