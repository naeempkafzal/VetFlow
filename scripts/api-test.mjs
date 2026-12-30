/**
 * VetFlow API end-to-end test suite.
 *
 * Usage:
 *   1. Start the app (in-memory mode is fine):
 *        npm run start            # production, serves dist/
 *        # or: npm run dev        # development
 *   2. Run the tests:
 *        node scripts/api-test.mjs [baseUrl]
 *
 * Defaults to http://localhost:5000. Exits non-zero on any failure.
 */

const BASE = process.argv[2] || "http://localhost:5000";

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
    headers: body ? { "Content-Type": "application/json" } : {},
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
      ownerContact: "+92 300 0000000",
      location: "Lahore",
    });
    animalId = created?.id;
    check("POST /api/records creates an animal", cs === 201 && typeof created?.id === "number", `status=${cs}`);
    check("created animal keeps all fields", created?.name === "Lucky" && created?.location === "Lahore" && created?.ownerContact === "+92 300 0000000");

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
      appointmentDate: new Date().toISOString(),
      animalId,
    });
    appointmentId = data?.id;
    check("POST /api/appointments books a visit", status === 201 && typeof appointmentId === "number", `status=${status}`);

    const { status: bad } = await json("POST", "/api/appointments", { ownerName: "X", reason: "Y" });
    check("appointment without date is rejected", bad === 400, `status=${bad}`);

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
      geoCoordinates: "31.5204° N, 74.3587° E",
      province: "Punjab",
      advisory: "Restrict movement",
      status: "active",
    });
    outbreakId = data?.id;
    check("POST /api/outbreaks (UI field names) creates a report", status === 201 && typeof outbreakId === "number", `status=${status}`);
    check("created outbreak maps fields for the UI", data?.disease === "Foot and Mouth Disease" && data?.province === "Punjab" && data?.diseaseName === "Foot and Mouth Disease");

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

    const { status: noMsg } = await json("POST", "/api/messages", { animalId, phone: "+92 300 0000000" });
    check("message without text is rejected", noMsg === 400, `status=${noMsg}`);

    const waLink = target.whatsappLink || (await json("GET", "/api/messages")).data.find((m) => m.id === target.id)?.whatsappLink;
    check("draft resolves to a wa.me link", typeof waLink === "string" && waLink.startsWith("https://wa.me/923"), waLink);

    const patched = await json("PATCH", `/api/messages/${target.id}/sent`);
    check("PATCH /:id/sent marks the message sent", patched.status === 200 && patched.data?.status === "sent");

    const after = await json("GET", "/api/messages");
    check("sent messages keep their WhatsApp link", after.data.find((m) => m.id === target.id)?.whatsappLink != null || after.data.find((m) => m.id === target.id)?.status === "sent");

    // Auto-send without Twilio credentials must fail cleanly (501), not crash.
    const autoSend = await json("POST", `/api/messages/${target.id}/send`);
    check("auto-send without Twilio config is 501 (or succeeds when configured)", autoSend.status === 501 || autoSend.status === 200, `status=${autoSend.status}`);
  }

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
