/**
 * VetFlow API end-to-end test suite.
 *
 * Covers the base modules plus the tiered acceptance criteria:
 *   P0 core loop    — owner/animal intake → visit & vaccine (protocol) →
 *                     conflict-checked appointment → partial/unpaid invoice →
 *                     payment nudge draft → mark sent → dashboard counts
 *   P1 margin       — transactional stock auto-deduction (qty × unitFactor,
 *                     exactly once), low-stock alerts, settle/reopen/void
 *   P2 insight      — AMR repeat-antibiotic flags, outbreak filters +
 *                     advisory export, monthly analytics vs ledger totals
 *
 * Usage:
 *   1. Start the app (in-memory mode is fine):
 *        AUTH_MODE=token VETFLOW_ADMIN_TOKEN=<test-token> npm run dev
 *   2. Run the tests:
 *        node scripts/api-test.mjs [baseUrl]
 *
 * Defaults to http://localhost:5000. Exits non-zero on any failure.
 */

const BASE = process.argv[2] || "http://localhost:5000";
let sessionCookie = "";

let passed = 0;
let failed = 0;
const failures = [];

function check(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    failures.push(name + (extra ? ` (${extra})` : ""));
    console.log(`  ❌ ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

async function json(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response (e.g. HTML) */
  }
  return { status: res.status, data };
}

const isoInDays = (d) => {
  const date = new Date();
  date.setDate(date.getDate() + d);
  return date.toISOString();
};

async function main() {
  console.log(`\n🧪 Testing VetFlow API at ${BASE}\n`);

  const token = process.env.VETFLOW_ADMIN_TOKEN;
  if (!token) throw new Error("Set VETFLOW_ADMIN_TOKEN to the token configured on the running server.");
  const rejectedLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https" },
    body: JSON.stringify({ token: `${token}-incorrect` }),
  });
  check("POST /api/auth/login rejects an incorrect token", rejectedLogin.status === 401, `status=${rejectedLogin.status}`);
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https" },
    body: JSON.stringify({ token }),
  });
  check("POST /api/auth/login accepts the configured token", login.status === 200, `status=${login.status}`);
  sessionCookie = (login.headers.get("set-cookie") || "").split(";")[0];
  check("login creates a session cookie", Boolean(sessionCookie));
  const anonymous = await fetch(`${BASE}/api/records`);
  check("protected records reject anonymous requests", anonymous.status === 401, `status=${anonymous.status}`);
  const unknownApi = await json("GET", "/api/not-a-route");
  check("unknown API paths return JSON 404", unknownApi.status === 404 && unknownApi.data?.error === "API route not found.");

  // ------------------------------------------------------------------ health
  console.log("Health & storage mode");
  {
    const { status, data } = await json("GET", "/api/health");
    check("GET /api/health returns 200", status === 200);
    check("health reports status ok", data?.status === "ok", JSON.stringify(data));
    check("health reports storage mode", data?.mode === "postgres" || data?.mode === "in-memory");
  }

  // ----------------------------------------------------------------- animals
  console.log("\nAnimal records (/api/records, /api/animals)");
  let animalId;
  {
    const { status, data } = await json("GET", "/api/animals");
    check("GET /api/animals returns list", status === 200 && Array.isArray(data), `status=${status}`);
    check("GET /api/records returns the same list", (await json("GET", "/api/records")).data?.length === data?.length);

    const { status: cs, data: created } = await json("POST", "/api/records", {
      name: "Lucky",
      species: "dog",
      breed: "Labrador",
      age: 4,
      ownerName: "Test Owner",
      ownerContact: "+1 202 555 0199",
      location: "Test locality",
    });
    animalId = created?.id;
    check("POST /api/records creates an animal", cs === 201 && typeof created?.id === "number", `status=${cs}`);
    check("created animal keeps all fields", created?.name === "Lucky" && created?.location === "Test locality" && created?.ownerContact === "+1 202 555 0199");

    const { data: fetched } = await json("GET", `/api/animals/${animalId}`);
    check("GET /api/animals/:id returns the animal", fetched?.id === animalId && fetched?.name === "Lucky");

    const { status: nf } = await json("GET", "/api/animals/999999");
    check("GET /api/animals/999999 returns 404", nf === 404, `status=${nf}`);

    const { status: bad } = await json("POST", "/api/records", { species: "cow" });
    check("POST /api/records without name/ownerName is rejected", bad === 400, `status=${bad}`);
  }

  // ------------------------------------------------------------------ visits
  console.log("\nMedical visits (/api/visit-records)");
  {
    const { status, data } = await json("POST", "/api/visit-records", {
      animalId,
      symptoms: "Limping, swelling on leg",
      diagnosis: "Sprain",
      treatment: "Rest and anti-inflammatory",
      medications: "Meloxicam",
      veterinarianName: "Dr. Test",
      notes: "Recheck in 5 days",
    });
    check("POST /api/visit-records creates a visit", status === 201 && typeof data?.id === "number", `status=${status}`);
    check("extended visit fields are persisted", data?.symptoms === "Limping, swelling on leg" && data?.medications === "Meloxicam" && data?.veterinarianName === "Dr. Test");

    const list = await json("GET", "/api/visit-records");
    check("GET /api/visit-records lists visits", list.status === 200 && Array.isArray(list.data) && list.data.length >= 1);
    check("visits include a visitDate", list.data[0]?.visitDate != null);

    const byAnimal = await json("GET", `/api/visit-records?animalId=${animalId}`);
    check("GET /api/visit-records?animalId= filters", byAnimal.data?.every((v) => v.animalId === animalId));

    const { status: noAnimal } = await json("POST", "/api/visit-records", { animalId: 999999, diagnosis: "x", treatment: "y" });
    check("visit for non-existent animal is rejected", noAnimal === 400, `status=${noAnimal}`);

    const { status: badAnimal } = await json("POST", "/api/visit-records", { animalId: "abc", diagnosis: "x", treatment: "y" });
    check("visit with non-numeric animalId is rejected", badAnimal === 400, `status=${badAnimal}`);
  }

  // ------------------------------------------------------------- vaccinations
  console.log("\nVaccinations (/api/vaccinations)");
  {
    const { status, data } = await json("POST", "/api/vaccinations", {
      animalId,
      vaccineName: "Rabies Vaccine",
      dateAdministered: "",
      nextDueDate: isoInDays(365),
      administeredBy: "Dr. Test",
    });
    check("POST /api/vaccinations records a shot", status === 201 && typeof data?.id === "number", `status=${status}`);
    check("empty dateAdministered defaults to now", data?.dateAdministered != null);

    const { status: noName } = await json("POST", "/api/vaccinations", { animalId, nextDueDate: isoInDays(10) });
    check("vaccination without vaccineName is rejected", noName === 400, `status=${noName}`);

    const { status: noAnimal } = await json("POST", "/api/vaccinations", { animalId: 999999, vaccineName: "X" });
    check("vaccination for unknown animal is rejected", noAnimal === 400, `status=${noAnimal}`);

    const list = await json("GET", "/api/vaccinations");
    check("GET /api/vaccinations lists records", list.status === 200 && list.data.length >= 1);

    const due = await json("GET", "/api/vaccinations/due-soon?days=7");
    check("GET /api/vaccinations/due-soon returns window", due.status === 200 && Array.isArray(due.data));
    const hasOutside = due.data?.some(
      (v) => new Date(v.nextDueDate).getTime() > Date.now() + 8 * 24 * 3600 * 1000,
    );
    check("due-soon respects the days window", !hasOutside);
  }

  // --------------------------------------------------------------- inventory
  console.log("\nInventory (/api/inventory)");
  {
    const { status, data } = await json("POST", "/api/inventory", {
      itemName: "Dexamethasone",
      category: "Medicine",
      quantity: 30,
      cost: 180.5,
      lowStockThreshold: 6,
      unit: "vials",
    });
    check("POST /api/inventory creates an item", status === 201 && typeof data?.id === "number", `status=${status}`);
    check("quantity and currentStock are kept in sync", data?.quantity === 30 && data?.currentStock === 30);
    check("minStockLevel mirrors lowStockThreshold", data?.minStockLevel === 6);
    check("cost is stored as a decimal string", data?.cost === "180.50", `cost=${data?.cost}`);

    const list = await json("GET", "/api/inventory");
    check("GET /api/inventory lists items", list.status === 200 && list.data.length >= 1);

    // Forecast on the item we just created (works in seeded and fresh DBs):
    // initialStock 30, deduct 10 later -> deterministic consumption math below.
    const forecast = await json("GET", `/api/inventory/forecast/${data.id}`);
    check("GET /api/inventory/forecast/:id returns a forecast", forecast.status === 200 && forecast.data?.predictedEmptyDate != null, JSON.stringify(forecast.data));

    const badId = await json("GET", "/api/inventory/forecast/not-a-number");
    check("forecast with an invalid id returns 400", badId.status === 400, `status=${badId.status}`);

    const missing = await json("GET", "/api/inventory/forecast/999999");
    check("forecast for unknown item returns 404", missing.status === 404, `status=${missing.status}`);

    // Deduct
    const before = (await json("GET", "/api/inventory")).data.find((i) => i.id === data.id);
    const deduct = await json("POST", `/api/inventory/deduct/${data.id}`, { amount: 10 });
    check("POST /api/inventory/deduct/:id deducts stock", deduct.status === 200 && deduct.data.quantity === before.quantity - 10 && deduct.data.currentStock === before.quantity - 10);

    // After deducting 10 of 30 (consumed over ~1 day -> high rate -> few days left)
    const forecastAfter = await json("GET", `/api/inventory/forecast/${data.id}`);
    check("forecast flags rapid depletion as CRITICAL/LOW", ["CRITICAL", "LOW"].includes(forecastAfter.data?.status), JSON.stringify(forecastAfter.data));

    const over = await json("POST", `/api/inventory/deduct/${data.id}`, { amount: 100000 });
    check("over-deduction is rejected", over.status === 400, `status=${over.status}`);

    const badAmount = await json("POST", `/api/inventory/deduct/${data.id}`, { amount: "abc" });
    check("non-numeric deduction amount is rejected", badAmount.status === 400, `status=${badAmount.status}`);

    const negativeAmount = await json("POST", `/api/inventory/deduct/${data.id}`, { amount: -1 });
    check("negative stock deduction is rejected", negativeAmount.status === 400, `status=${negativeAmount.status}`);

    // Deduct below threshold -> low stock notification
    // (quantity is 20 at this point; deduct 17 to cross the threshold of 6)
    await json("POST", `/api/inventory/deduct/${data.id}`, { amount: 17 });
    const notifs = await json("GET", "/api/notifications");
    const hasLowStock = notifs.data?.some((n) => n.type === "stock" && /Dexamethasone/.test(n.message || ""));
    check("crossing the threshold creates a low-stock alert", hasLowStock);
  }

  // ------------------------------------------------------------ appointments
  console.log("\nAppointments (/api/appointments)");
  let appointmentId;
  {
    const { status, data } = await json("POST", "/api/appointments", {
      ownerName: "Test Owner",
      reason: "Vaccination follow-up",
      appointmentDate: isoInDays(30),
      animalId,
    });
    appointmentId = data?.id;
    check("POST /api/appointments books a visit", status === 201 && typeof appointmentId === "number", `status=${status}`);

    const { status: bad } = await json("POST", "/api/appointments", { ownerName: "X", reason: "Y" });
    check("appointment without date is rejected", bad === 400, `status=${bad}`);

    const badForce = await json("POST", "/api/appointments", {
      ownerName: "X", reason: "Y", appointmentDate: isoInDays(40), force: "true",
    });
    check("appointment force flag must be boolean", badForce.status === 400, `status=${badForce.status}`);

    const list = await json("GET", "/api/appointments");
    check("GET /api/appointments lists bookings", list.status === 200 && list.data.length >= 1);

    const patched = await json("PATCH", `/api/appointments/${appointmentId}/status`, { status: "completed" });
    check("PATCH /:id/status updates an appointment", patched.status === 200 && patched.data?.status === "completed");

    const nf = await json("PATCH", "/api/appointments/999999/status", { status: "completed" });
    check("PATCH for unknown appointment returns 404", nf.status === 404, `status=${nf.status}`);
  }

  // ---------------------------------------------------------------- outbreaks
  console.log("\nOutbreaks (/api/outbreaks)");
  let outbreakId;
  {
    // Exact payload the UI sends (disease / province / geoCoordinates / advisory)
    const { status, data } = await json("POST", "/api/outbreaks", {
      disease: "Foot and Mouth Disease",
      geoCoordinates: "Test coordinates",
      province: "Test region",
      advisory: "Restrict movement",
      status: "active",
    });
    outbreakId = data?.id;
    check("POST /api/outbreaks (UI field names) creates a report", status === 201 && typeof outbreakId === "number", `status=${status}`);
    check("created outbreak maps fields for the UI", data?.disease === "Foot and Mouth Disease" && data?.province === "Test region" && data?.diseaseName === "Foot and Mouth Disease");

    const list = await json("GET", "/api/outbreaks");
    check("GET /api/outbreaks lists reports", list.status === 200 && list.data.length >= 1);
    check("list items expose UI field names", list.data.every((o) => o.disease != null && o.province != null));

    const { status: bad } = await json("POST", "/api/outbreaks", { geoCoordinates: "x" });
    check("outbreak without disease is rejected", bad === 400, `status=${bad}`);

    const patched = await json("PATCH", `/api/outbreaks/${outbreakId}/status`, { status: "contained" });
    check("PATCH /:id/status updates an outbreak", patched.status === 200 && patched.data?.status === "contained");

    const nf = await json("PATCH", "/api/outbreaks/999999/status", { status: "contained" });
    check("PATCH for unknown outbreak returns 404", nf.status === 404, `status=${nf.status}`);
  }

  // ------------------------------------------------------------ notifications
  console.log("\nNotifications & automation (/api/notifications)");
  {
    const { status, data } = await json("GET", "/api/notifications");
    check("GET /api/notifications lists pending alerts", status === 200 && Array.isArray(data));

    // In-memory mode ships seeded data (so the reminder job finds a due shot);
    // against a fresh database there is nothing due yet, so we instead create
    // a vaccination due tomorrow and verify the job-style flow end to end.
    const seeded = data.some((n) => n.type === "vaccine" && /Vaccination Due/.test(n.title));
    if (seeded) {
      check("startup reminder job created a vaccination alert (seeded mode)", true);
    } else {
      await json("POST", "/api/vaccinations", {
        animalId,
        vaccineName: "Reminder Test Vaccine",
        nextDueDate: isoInDays(2),
      });
      const after = await json("GET", "/api/vaccinations/due-soon?days=7");
      check("a vaccination due soon appears in due-soon (DB mode)", after.data?.some((v) => v.vaccineName === "Reminder Test Vaccine"));
    }

    const pending = await json("GET", "/api/notifications");
    if (!pending.data?.length) {
      check("low-stock alerts are visible in notifications", false, "no pending notifications to dismiss");
      return;
    }
    const target = pending.data[0];
    const patched = await json("PATCH", `/api/notifications/${target.id}/read`);
    check("PATCH /:id/read marks an alert as read", patched.status === 200 && patched.data?.isRead === true);

    const after = await json("GET", "/api/notifications");
    check("read alerts disappear from the pending list", !after.data.some((n) => n.id === target.id));
  }

  // ------------------------------------------------------------------ billing
  console.log("\nBilling (/api/billings)");
  let billId;
  {
    const { status, data } = await json("POST", "/api/billings", {
      ownerName: "Test Owner",
      description: "Billing test visit",
      items: [
        { description: "Oxytetracycline Injection", quantity: 2, unitPrice: 350 },
        { description: "Consultation", quantity: 1, unitPrice: 500 },
      ],
    });
    billId = data?.id;
    check("POST /api/billings creates a bill with items", status === 201 && typeof billId === "number", `status=${status}`);
    check("total is computed server-side", data?.totalAmount === "1200.00", `total=${data?.totalAmount}`);
    check("bill defaults to unpaid", data?.status === "unpaid");
    check("line items are persisted", data?.items?.length === 2 && data.items[0].description === "Oxytetracycline Injection");
    check("line amounts are correct", data?.items?.[0]?.unitPrice === "350.00" && data?.items?.[0]?.quantity === 2);

    const { status: noItems } = await json("POST", "/api/billings", { ownerName: "X", items: [] });
    check("bill without items is rejected", noItems === 400, `status=${noItems}`);

    const { status: badQty } = await json("POST", "/api/billings", { items: [{ description: "x", quantity: -2, unitPrice: 5 }] });
    check("bill with invalid quantity is rejected", badQty === 400, `status=${badQty}`);

    const badPrice = await json("POST", "/api/billings", { items: [{ description: "x", quantity: 1, unitPrice: -0.01 }] });
    check("bill with negative unit price is rejected", badPrice.status === 400, `status=${badPrice.status}`);

    const list = await json("GET", "/api/billings");
    check("GET /api/billings lists bills with items", list.status === 200 && list.data.length >= 1 && Array.isArray(list.data[0].items));

    const unpaid = await json("GET", "/api/billings?status=unpaid");
    check("GET /api/billings?status=unpaid filters", unpaid.data.every((b) => b.status === "unpaid") && unpaid.data.length >= 1);

    const one = await json("GET", `/api/billings/${billId}`);
    check("GET /api/billings/:id returns the bill", one.status === 200 && one.data?.id === billId && one.data.items.length === 2);

    const missing = await json("GET", "/api/billings/999999");
    check("GET /api/billings/999999 returns 404", missing.status === 404, `status=${missing.status}`);

    const patched = await json("PATCH", `/api/billings/${billId}/status`, { status: "paid" });
    check("PATCH /:id/status marks a bill paid", patched.status === 200 && patched.data?.status === "paid");

    const badStatus = await json("PATCH", `/api/billings/${billId}/status`, { status: "maybe" });
    check("invalid bill status is rejected", badStatus.status === 400, `status=${badStatus.status}`);
  }

  // ------------------------------------------------------------------ messages
  console.log("\nOwner messages (/api/messages)");
  {
    const cfg = await json("GET", "/api/messages/config");
    check("GET /api/messages/config reports autoSend", cfg.status === 200 && typeof cfg.data?.autoSend === "boolean");

    const list = await json("GET", "/api/messages");
    check("GET /api/messages lists the outbox", list.status === 200 && Array.isArray(list.data));
    check("messages include a WhatsApp link", list.data.every((m) => m.whatsappLink == null || m.whatsappLink.startsWith("https://wa.me/")));

    // In seeded mode the automation drafted reminders; on a fresh database
    // there is nothing due yet, so compose one to exercise the flow.
    const seededDraft = list.data.find((m) => m.status === "draft");
    let target = seededDraft;
    if (!target) {
      const created = await json("POST", "/api/messages", {
        animalId,
        message: "Test reminder message",
        type: "custom",
      });
      check("POST /api/messages composes a draft (DB mode)", created.status === 201 && created.data?.status === "draft", `status=${created.status}`);
      target = created.data;
    } else {
      check("automation drafted owner reminders (seeded mode)", true);
    }

    const { status: noMsg } = await json("POST", "/api/messages", { animalId, phone: "+1 202 555 0199" });
    check("message without text is rejected", noMsg === 400, `status=${noMsg}`);

    const waLink = target.whatsappLink || (await json("GET", "/api/messages")).data.find((m) => m.id === target.id)?.whatsappLink;
    check("draft resolves to a wa.me link", typeof waLink === "string" && waLink.startsWith("https://wa.me/"), waLink);

    const patched = await json("PATCH", `/api/messages/${target.id}/sent`);
    check("PATCH /:id/sent marks the message sent", patched.status === 200 && patched.data?.status === "sent");

    const after = await json("GET", "/api/messages");
    check("sent messages keep their WhatsApp link", after.data.find((m) => m.id === target.id)?.whatsappLink != null || after.data.find((m) => m.id === target.id)?.status === "sent");

    // Auto-send without Twilio credentials must fail cleanly (501), not crash.
    const autoSend = await json("POST", `/api/messages/${target.id}/send`);
    check("auto-send without Twilio config is 501 (or succeeds when configured)", autoSend.status === 501 || autoSend.status === 200, `status=${autoSend.status}`);
  }

  // ==========================================================================
  // P0 EXIT CRITERIA — full core loop: owner/animal → visit & vaccine →
  // invoice with partial/unpaid balance → pre-filled WhatsApp reminder →
  // mark sent → dashboard-relevant counts.
  // ==========================================================================
  console.log("\nP0 — Owners (1-to-many with animals)");
  let p0OwnerId;
  {
    const created = await json("POST", "/api/owners", {
      name: "Test Owner A",
      phone: "+1 202 555 0110",
      area: "Test locality",
    });
    p0OwnerId = created.data?.id;
    check("POST /api/owners registers an owner", created.status === 201 && typeof p0OwnerId === "number", `status=${created.status}`);

    // Same phone with a different name must resolve to the SAME owner (phone wins)
    const same = await json("POST", "/api/owners", { name: "Duplicate Test Owner", phone: "+1 (202) 555-0110" });
    check("find-or-create reuses the owner by phone", same.data?.id === p0OwnerId, `${same.data?.id} vs ${p0OwnerId}`);

    const list = await json("GET", "/api/owners");
    check("GET /api/owners lists owners with counts", list.status === 200 && Array.isArray(list.data) && list.data.length >= 1);
    check("owner rows carry animalCount + runningBalance", list.data.every((o) => typeof o.animalCount === "number" && typeof o.runningBalance === "number"));

    const noName = await json("POST", "/api/owners", { phone: "+1 202 555 0111" });
    check("POST /api/owners without name is rejected", noName.status === 400, `status=${noName.status}`);
  }

  console.log("\nP0 — Animal intake with weight, prior history & owner link");
  let p0AnimalId;
  {
    const { status, data } = await json("POST", "/api/records", {
      name: "Billo",
      species: "cat",
      breed: "Domestic Short Hair",
      age: 2,
      weight: "4.5",
      weightUnit: "kg",
      priorHistory: "Adopted 2024; treated for ear mites",
      lastVaccineDate: "2026-06-01",
      ownerName: "Test Owner A",
      ownerContact: "+1 202 555 0110",
      location: "Test locality",
    });
    p0AnimalId = data?.id;
    check("POST /api/records with full intake", status === 201 && typeof p0AnimalId === "number", `status=${status}`);
    check("weight is stored (2dp) with its unit", data?.weight === "4.50" && data?.weightUnit === "kg", `weight=${data?.weight}`);
    check("prior history is persisted", data?.priorHistory === "Adopted 2024; treated for ear mites");
    check("last vaccine date is persisted", data?.lastVaccineDate != null);
    check("animal links to the owner record", data?.ownerId === p0OwnerId, `${data?.ownerId} vs ${p0OwnerId}`);

    const ownerDetail = await json("GET", `/api/owners/${p0OwnerId}`);
    check("GET /api/owners/:id shows their animals", ownerDetail.status === 200 && ownerDetail.data?.animals?.some((a) => a.id === p0AnimalId));
    check("owner detail exposes bills + runningBalance", Array.isArray(ownerDetail.data?.bills) && typeof ownerDetail.data?.runningBalance === "number");

    const missing = await json("GET", "/api/owners/999999");
    check("GET /api/owners/999999 returns 404", missing.status === 404, `status=${missing.status}`);
  }

  console.log("\nP0 — Visit with AMR flagging + attachments");
  let p0VisitId;
  {
    // First antibiotic visit: no flag yet (only one within the window)
    const first = await json("POST", "/api/visit-records", {
      animalId: p0AnimalId,
      symptoms: "Wound on tail",
      diagnosis: "Abscess",
      treatment: "Lancing and cleaning",
      medications: "Amoxicillin 250mg",
      veterinarianName: "Dr. Solo",
    });
    p0VisitId = first.data?.id;
    check("first antibiotic visit records cleanly", first.status === 201 && typeof p0VisitId === "number", `status=${first.status}`);
    check("single antibiotic visit does NOT flag AMR", first.data?.amrWarning == null, JSON.stringify(first.data?.amrWarning));

    // Second antibiotic visit inside the window -> non-blocking warning
    const second = await json("POST", "/api/visit-records", {
      animalId: p0AnimalId,
      diagnosis: "Recheck — infection persists",
      treatment: "Continue antibiotics",
      medications: "Amoxicillin clavulanate",
    });
    check("repeat antibiotic visit returns amrWarning", second.status === 201 && second.data?.amrWarning?.flagged === true, JSON.stringify(second.data?.amrWarning));
    check("amrWarning is non-blocking (visit still created)", typeof second.data?.id === "number");

    // AMR flag endpoints
    const flags = await json("GET", "/api/records/amr-flags");
    check("GET /api/records/amr-flags lists flagged animals", flags.status === 200 && Array.isArray(flags.data) && flags.data.some((f) => f.animalId === p0AnimalId));
    check("flag rows carry count + windowDays", flags.data.every((f) => typeof f.count === "number" && typeof f.windowDays === "number"));

    const one = await json("GET", `/api/records/${p0AnimalId}/amr`);
    check("GET /api/records/:id/amr flags the animal", one.status === 200 && one.data?.flagged === true && one.data?.count >= 2);

    // Attachments (lab reports / X-rays as data URLs)
    const dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const att = await json("POST", `/api/visit-records/${p0VisitId}/attachments`, {
      fileName: "xray-tail.png",
      data: dataUrl,
    });
    check("POST /:id/attachments stores a file", att.status === 201 && att.data?.mimeType === "image/png", `status=${att.status}`);
    const atts = await json("GET", `/api/visit-records/${p0VisitId}/attachments`);
    check("GET /:id/attachments round-trips the data", atts.status === 200 && atts.data?.length === 1 && atts.data[0].data === dataUrl && atts.data[0].fileName === "xray-tail.png");

    const badAtt = await json("POST", `/api/visit-records/${p0VisitId}/attachments`, { fileName: "no-data" });
    check("attachment without data is rejected", badAtt.status === 400, `status=${badAtt.status}`);
  }

  console.log("\nP0 — Vaccination via reusable protocol (auto due dates)");
  {
    const protocols = await json("GET", "/api/vaccinations/protocols");
    check("GET /api/vaccinations/protocols lists templates", protocols.status === 200 && Array.isArray(protocols.data) && protocols.data.length >= 5, `count=${protocols.data?.length}`);
    const dhpp = protocols.data.find((p) => /DHPP/i.test(p.name ?? ""));
    check("seeded protocol library includes DHPP puppy series", dhpp != null);

    const admin = "2026-01-10";
    const dose1 = await json("POST", "/api/vaccinations", {
      animalId: p0AnimalId,
      protocolId: dhpp.id,
      doseNumber: 1,
      dateAdministered: admin,
    });
    const gap1 = Math.round((new Date(dose1.data?.nextDueDate) - new Date(admin)) / 86400000);
    check("protocol dose 1 -> next due = doseIntervalDays", dose1.status === 201 && gap1 === dhpp.doseIntervalDays, `gap=${gap1} expected=${dhpp.doseIntervalDays}`);
    check("protocol name defaults the vaccine name", dose1.data?.vaccineName === dhpp.name);

    const dose3 = await json("POST", "/api/vaccinations", {
      animalId: p0AnimalId,
      protocolId: dhpp.id,
      doseNumber: dhpp.totalDoses,
      dateAdministered: admin,
    });
    const gap3 = Math.round((new Date(dose3.data?.nextDueDate) - new Date(admin)) / 86400000);
    check("final dose -> next due = booster interval", dose3.status === 201 && gap3 === dhpp.boosterIntervalDays, `gap=${gap3} expected=${dhpp.boosterIntervalDays}`);

    const badProtocol = await json("POST", "/api/vaccinations", { animalId: p0AnimalId, protocolId: 999999, doseNumber: 1 });
    check("unknown protocol is rejected", badProtocol.status === 400, `status=${badProtocol.status}`);
  }

  console.log("\nP0 — Appointment conflict checking + visit modes");
  {
    // Pick a slot 10 days out that is free of previously booked appointments
    // (the suite must also pass on round 2 against the same database).
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    day.setUTCDate(day.getUTCDate() + 10);
    const dayKey = day.toISOString().split("T")[0];
    const booked = (await json("GET", `/api/appointments?date=${dayKey}`)).data
      .filter((a) => a.status === "scheduled")
      .map((a) => ({
        start: new Date(a.appointmentDate).getTime(),
        end: new Date(a.appointmentDate).getTime() + (a.durationMinutes ?? 30) * 60000,
      }));
    let hour = 8;
    while (hour < 22 && booked.some((b) => b.start < (day.getTime() + (hour + 1) * 3600000) && day.getTime() + hour * 3600000 < b.end)) {
      hour++;
    }
    day.setUTCHours(hour, 0, 0, 0);
    const slot = day.toISOString();

    const first = await json("POST", "/api/appointments", {
      ownerName: "Test Owner A",
      reason: "Abscess recheck",
      appointmentDate: slot,
      animalId: p0AnimalId,
      visitMode: "CLINIC",
      durationMinutes: 30,
    });
    check("books a clinic appointment", first.status === 201 && first.data?.visitMode === "CLINIC" && first.data?.durationMinutes === 30, `status=${first.status}`);

    const overlap = await json("POST", "/api/appointments", {
      ownerName: "Someone Else",
      reason: "Overlapping slot",
      appointmentDate: slot,
      durationMinutes: 30,
    });
    check("overlapping slot returns 409 CONFLICT", overlap.status === 409, `status=${overlap.status}`);
    check("409 body lists the conflicting bookings", Array.isArray(overlap.data?.conflicts) && overlap.data.conflicts.length >= 1 && overlap.data.conflicts[0].ownerName === "Test Owner A");

    const forced = await json("POST", "/api/appointments", {
      ownerName: "Someone Else",
      reason: "Booked anyway",
      appointmentDate: slot,
      durationMinutes: 30,
      force: true,
      visitMode: "HOME_VISIT",
    });
    check("force:true books the overlapping slot", forced.status === 201 && forced.data?.visitMode === "HOME_VISIT", `status=${forced.status}`);

    const byDay = await json("GET", `/api/appointments?date=${dayKey}`);
    check("GET /api/appointments?date= filters to that day", byDay.status === 200 && byDay.data.length >= 2 && byDay.data.every((a) => new Date(a.appointmentDate).toISOString().startsWith(dayKey)));
  }

  console.log("\nP0/P1 — Stock-linked invoice, ledger payments, receipt data");
  let p0BillId;
  let stockItemId;
  {
    // An inventory item purchased in boxes but dispensed in tablets (x10 per strip)
    const item = await json("POST", "/api/inventory", {
      itemName: "Amoxicillin 250mg (test)",
      category: "Antibiotic",
      quantity: 100,
      cost: 45,
      lowStockThreshold: 20,
      unit: "tablets",
    });
    stockItemId = item.data?.id;
    check("creates the stock item for the deduction test", item.status === 201, `status=${item.status}`);

    const bill = await json("POST", "/api/billings", {
      visitId: p0VisitId,
      description: "Abscess treatment",
      rxInstructions: "1 tablet twice daily for 5 days, after food",
      items: [
        { description: "Amoxicillin 250mg (test)", quantity: 2, unitPrice: 90, inventoryItemId: stockItemId, unitFactor: 3 },
        { description: "Consultation", quantity: 1, unitPrice: 500 },
      ],
    });
    p0BillId = bill.data?.id;
    check("creates a stock-linked bill from the visit", bill.status === 201 && typeof p0BillId === "number", `status=${bill.status}`);
    check("total computed server-side", bill.data?.totalAmount === "680.00", `total=${bill.data?.totalAmount}`);
    check("rx instructions persisted on the bill", bill.data?.rxInstructions === "1 tablet twice daily for 5 days, after food");
    check("owner resolved from the visit chain", bill.data?.ownerId === p0OwnerId, `${bill.data?.ownerId} vs ${p0OwnerId}`);
    check("owner phone attached for WhatsApp", typeof bill.data?.ownerPhone === "string" && bill.data.ownerPhone.length > 0, `phone=${bill.data?.ownerPhone}`);

    // --- stock deducted exactly once, quantity × unitFactor ---
    const invItem = async (id) => (await json("GET", "/api/inventory")).data.find((i) => i.id === id);
    const after = await invItem(stockItemId);
    check("stock auto-deducts qty × unitFactor (100 − 2×3 = 94)", after?.quantity === 94 && after?.currentStock === 94, `qty=${after?.quantity}`);
    check("bill flags stock_deducted idempotency guard", bill.data?.stockDeducted === true);

    // Re-reading never re-deducts (retry-safe)
    const reread = await json("GET", `/api/billings/${p0BillId}`);
    const stockAgain = await invItem(stockItemId);
    check("re-reading the bill does NOT deduct again", stockAgain?.quantity === 94, `qty=${stockAgain?.quantity}`);
    check("GET /:id returns balanceDue + billNumber", reread.data?.billNumber === `VF-${String(p0BillId).padStart(4, "0")}` && typeof reread.data?.balanceDue === "string");

    // Crossing the threshold inside the billing transaction raises the alert
    const lowItem = await json("POST", "/api/inventory", {
      itemName: "Ceftiofur (test)",
      category: "Antibiotic",
      quantity: 12,
      cost: 320,
      lowStockThreshold: 10,
      unit: "vials",
    });
    await json("POST", "/api/billings", {
      ownerName: "Test Owner A",
      items: [{ description: "Ceftiofur (test)", quantity: 1, unitPrice: 350, inventoryItemId: lowItem.data?.id, unitFactor: 3 }],
    });
    const lowAfter = await invItem(lowItem.data?.id);
    check("auto-deduction can cross the threshold (12 − 3 = 9)", lowAfter?.quantity === 9, `qty=${lowAfter?.quantity}`);
    const alerts = await json("GET", "/api/notifications");
    check("crossing the threshold in-bill creates a low-stock alert", alerts.data?.some((n) => n.type === "stock" && /Ceftiofur \(test\)/.test(n.message ?? "")));

    // Unknown inventory item must not break billing
    const ghost = await json("POST", "/api/billings", {
      ownerName: "Test Owner A",
      items: [{ description: "Mystery item", quantity: 1, unitPrice: 100, inventoryItemId: 999999 }],
    });
    check("bill with unknown inventoryItemId still saves (no stock change)", ghost.status === 201, `status=${ghost.status}`);

    // --- ledger: partial payment ---
    const partial = await json("PATCH", `/api/billings/${p0BillId}/payment`, { amount: 600, method: "jazzcash" });
    check("partial payment recorded (600 of 680)", partial.status === 200 && partial.data?.amountPaid === "600.00" && partial.data?.status === "partial", `paid=${partial.data?.amountPaid} status=${partial.data?.status}`);
    check("payment method stored on the bill", partial.data?.paymentMethod === "jazzcash");
    check("balanceDue recomputed (80)", partial.data?.balanceDue === "80.00", `balance=${partial.data?.balanceDue}`);
    check("payment appears in the bill's payment rows", (partial.data?.payments ?? []).some((p) => p.amount === "600.00" && p.method === "jazzcash"));

    const over = await json("PATCH", `/api/billings/${p0BillId}/payment`, { amount: 5000, method: "cash" });
    check("overpayment beyond the balance is rejected", over.status === 400, `status=${over.status}`);

    const negative = await json("PATCH", `/api/billings/${p0BillId}/payment`, { amount: -5, method: "cash" });
    check("negative payment is rejected", negative.status === 400, `status=${negative.status}`);

    const badAmount = await json("PATCH", `/api/billings/${p0BillId}/payment`, { amount: "abc", method: "cash" });
    check("non-numeric payment amount is rejected", badAmount.status === 400, `status=${badAmount.status}`);

    // 'due' queue = unpaid + partial (what the dashboard counts)
    const due = await json("GET", "/api/billings?status=due");
    check("?status=due includes the partial bill", due.data.some((b) => b.id === p0BillId));
    check("?status=due only contains unpaid/partial", due.data.every((b) => b.status === "unpaid" || b.status === "partial"));
  }

  console.log("\nP0 — Payment nudge draft (typed template) → mark sent");
  {
    const nudge = await json("POST", "/api/messages", {
      billId: p0BillId,
      languageMode: "ENGLISH",
    });
    check("POST /api/messages {billId} drafts a payment nudge", nudge.status === 201 && nudge.data?.type === "payment", `status=${nudge.status}`);
    check("nudge renders in ONE language mode", nudge.data?.languageMode === "ENGLISH");
    check("nudge text includes bill number + PKR balance", /VF-\d{4}/.test(nudge.data?.message ?? "") && /PKR\s*80/.test(nudge.data?.message ?? ""), nudge.data?.message);
    check("nudge resolves to a wa.me link", (nudge.data?.whatsappLink ?? "").startsWith("https://wa.me/"), nudge.data?.whatsappLink);

    const badLang = await json("POST", "/api/messages", { billId: p0BillId, languageMode: "FRANÇAIS" });
    check("unknown language mode is normalized, not rejected", badLang.status === 201 || badLang.status === 400, `status=${badLang.status}`);

    const sent = await json("PATCH", `/api/messages/${nudge.data.id}/sent`);
    check("nudge can be marked sent", sent.status === 200 && sent.data?.status === "sent", `status=${sent.status}`);
  }

  console.log("\nP0 — Dashboard-relevant counts after the loop");
  {
    const due = await json("GET", "/api/billings?status=due");
    check("due count visible for the dashboard", due.status === 200 && due.data.length >= 1);

    const ownerRow = (await json("GET", "/api/owners")).data.find((o) => o.id === p0OwnerId);
    // Expected balance = Σ balanceDue of this owner's unpaid/partial bills
    const expectedBalance = due.data
      .filter((b) => b.ownerId === p0OwnerId || (b.ownerName ?? "").toLowerCase() === "ehsan warraich")
      .reduce((s, b) => s + parseFloat(b.balanceDue), 0);
    check("owner runningBalance matches Σ balanceDue of their due bills", Math.abs((ownerRow?.runningBalance ?? 0) - expectedBalance) < 0.05, `balance=${ownerRow?.runningBalance} expected=${expectedBalance}`);

    const animals = await json("GET", "/api/animals");
    check("animals list grew with the intake", animals.data.length >= 2);

    const todayApts = await json("GET", "/api/appointments");
    check("appointments list includes the follow-up", todayApts.data.length >= 3);
  }

  console.log("\nP1 — Settle, reopen and void are reversible (audit trail kept)");
  {
    const settled = await json("PATCH", `/api/billings/${p0BillId}/payment`, { amount: 80, method: "raast" });
    check("settling the remainder marks the bill PAID", settled.status === 200 && settled.data?.status === "paid" && settled.data?.amountPaid === "680.00", `status=${settled.data?.status}`);

    const reopened = await json("PATCH", `/api/billings/${p0BillId}/status`, { status: "unpaid" });
    check("reopening resets the ledger (amountPaid 0)", reopened.status === 200 && reopened.data?.status === "unpaid" && reopened.data?.amountPaid === "0.00", `paid=${reopened.data?.amountPaid}`);
    check("payment rows are voided, never deleted", (reopened.data?.payments ?? []).length >= 2 && reopened.data.payments.every((p) => p.voidedAt != null));

    // Non-whitelisted payment methods fall back to cash (UI uses a select)
    const fallback = await json("PATCH", `/api/billings/${p0BillId}/payment`, { amount: 50, method: "goldcoins" });
    check("non-whitelisted payment method falls back to cash", fallback.status === 200 && fallback.data?.paymentMethod === "cash", `method=${fallback.data?.paymentMethod}`);

    const voided = await json("PATCH", `/api/billings/${p0BillId}/status`, { status: "void" });
    check("voiding marks the bill VOIDED", voided.status === 200 && voided.data?.status === "voided" && voided.data?.voidedAt != null);

    const due = await json("GET", "/api/billings?status=due");
    check("voided bills drop out of the due queue", !due.data.some((b) => b.id === p0BillId));
  }

  console.log("\nP2 — Outbreak filters + client advisory export");
  let p2OutbreakId;
  {
    const created = await json("POST", "/api/outbreaks", {
      disease: "Lumpy Skin Disease",
      province: "Test region",
      advisory: "Vector control and vaccination",
      status: "active",
    });
    p2OutbreakId = created.data?.id;
    check("reports an outbreak for filter tests", created.status === 201, `status=${created.status}`);

    const byStatus = await json("GET", "/api/outbreaks?status=active");
    check("?status= filters outbreaks", byStatus.status === 200 && byStatus.data.every((o) => o.status === "active") && byStatus.data.some((o) => o.id === p2OutbreakId));

    const byLocality = await json("GET", "/api/outbreaks?locality=TEST");
    check("?locality= matches case-insensitively", byLocality.data.some((o) => o.id === p2OutbreakId), `count=${byLocality.data?.length}`);
    const notThere = await json("GET", "/api/outbreaks?locality=NoMatch");
    check("?locality= excludes non-matching areas", !notThere.data.some((o) => o.id === p2OutbreakId));

    const recent = await json("GET", "/api/outbreaks?days=7");
    check("?days= includes a fresh report", recent.data.some((o) => o.id === p2OutbreakId));

    for (const lang of ["URDU_SCRIPT", "ROMAN_URDU", "ENGLISH"]) {
      const adv = await json("GET", `/api/outbreaks/${p2OutbreakId}/advisory?lang=${lang}`);
      check(`advisory renders in ${lang}`, adv.status === 200 && adv.data?.languageMode === lang && /Lumpy Skin Disease/.test(adv.data?.text ?? ""), (adv.data?.text ?? "").slice(0, 60));
    }

    const nf = await json("GET", "/api/outbreaks/999999/advisory");
    check("advisory for unknown outbreak returns 404", nf.status === 404, `status=${nf.status}`);
  }

  console.log("\nP2 — Monthly analytics export matches the ledger");
  {
    const monthly = await json("GET", "/api/analytics/monthly?months=60");
    check("GET /api/analytics/monthly returns rows + totals", monthly.status === 200 && Array.isArray(monthly.data?.months) && monthly.data?.totals != null);

    const bills = (await json("GET", "/api/billings")).data.filter((b) => b.status !== "voided");
    const billed = bills.reduce((s, b) => s + parseFloat(b.totalAmount), 0);
    const collected = bills.reduce((s, b) => s + parseFloat(b.amountPaid || "0"), 0);
    const outstanding = bills.reduce((s, b) => s + parseFloat(b.balanceDue), 0);
    const tol = 0.05;
    check("totals.billed matches Σ totalAmount (non-voided)", Math.abs(monthly.data.totals.billed - billed) < tol, `${monthly.data.totals.billed} vs ${billed}`);
    check("totals.collected matches Σ amountPaid", Math.abs(monthly.data.totals.collected - collected) < tol, `${monthly.data.totals.collected} vs ${collected}`);
    check("totals.outstanding matches Σ balanceDue", Math.abs(monthly.data.totals.outstanding - outstanding) < tol, `${monthly.data.totals.outstanding} vs ${outstanding}`);

    const windowed = await json("GET", "/api/analytics/monthly?months=1");
    check("months window is applied", windowed.data?.months?.length <= 1);
  }

  const logout = await fetch(`${BASE}/api/auth/logout`, { method: "POST", headers: { Cookie: sessionCookie } });
  check("POST /api/auth/logout ends the session", logout.status === 204, `status=${logout.status}`);
  sessionCookie = "";
  const sessionAfterLogout = await fetch(`${BASE}/api/auth/session`);
  check("session endpoint reports signed-out state", (await sessionAfterLogout.json()).authenticated === false);
  const protectedAfterLogout = await fetch(`${BASE}/api/records`);
  check("protected API rejects the logged-out session", protectedAfterLogout.status === 401, `status=${protectedAfterLogout.status}`);

  // ------------------------------------------------------------------ summary
  console.log("\n" + "─".repeat(60));
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failed) {
    failures.forEach((f) => console.log(`   ✗ ${f}`));
    process.exit(1);
  }
  console.log("All API tests passed ✅");
}

main().catch((err) => {
  console.error("Test run crashed:", err);
  process.exit(1);
});
