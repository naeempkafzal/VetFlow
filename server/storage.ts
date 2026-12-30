import {
  appointments,
  billings,
  billItems,
  inventory,
  notifications,
  ownerMessages,
  outbreaks,
  visitRecords,
  animals,
  vaccinations,
  type Animal,
  type Appointment,
  type BillItem,
  type Billing,
  type InventoryItem,
  type Notification,
  type Outbreak,
  type OwnerMessage,
  type Vaccination,
  type VisitRecord,
} from "@shared/schema";
import { eq, asc, desc, sql, and, gte, lte } from "drizzle-orm";
import { db, pool, hasDatabase, pingDatabase } from "./db";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NewAnimal = typeof animals.$inferInsert;
export type NewAppointment = typeof appointments.$inferInsert;
export type NewInventoryItem = typeof inventory.$inferInsert;
export type NewVisitRecord = typeof visitRecords.$inferInsert;
export type NewVaccination = typeof vaccinations.$inferInsert;
export type NewOutbreak = typeof outbreaks.$inferInsert;
export type NewBilling = typeof billings.$inferInsert;
export type NewNotification = typeof notifications.$inferInsert;
export type NewOwnerMessage = typeof ownerMessages.$inferInsert;

/** Input line item for creating a bill (total is computed server-side). */
export interface BillItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
}

/** A billing together with its line items. */
export interface BillWithItems extends Billing {
  items: BillItem[];
}

/** Bill creation input — the total is always computed server-side. */
export type BillingDraft = Omit<NewBilling, "totalAmount">;

export interface InventoryForecast {
  itemId: number;
  itemName: string;
  quantity: number;
  currentStock: number;
  dailyConsumption: number;
  predictedDaysRemaining: number;
  predictedEmptyDate: string;
  status: "CRITICAL" | "LOW" | "OK";
}

export interface IStorage {
  // Animals
  getAnimals(): Promise<Animal[]>;
  getAnimal(id: number): Promise<Animal | undefined>;
  createAnimal(animal: NewAnimal): Promise<Animal>;

  // Appointments
  getAppointments(): Promise<Appointment[]>;
  createAppointment(appointment: NewAppointment): Promise<Appointment>;
  updateAppointmentStatus(id: number, status: string): Promise<Appointment | undefined>;

  // Inventory
  getInventory(): Promise<InventoryItem[]>;
  getInventoryItem(id: number): Promise<InventoryItem | undefined>;
  createInventoryItem(item: NewInventoryItem): Promise<InventoryItem>;
  deductStock(id: number, amount: number): Promise<InventoryItem>;

  // Visits
  getVisitRecords(animalId?: number): Promise<VisitRecord[]>;
  createVisitRecord(record: NewVisitRecord): Promise<VisitRecord>;

  // Vaccinations
  getVaccinations(animalId?: number): Promise<Vaccination[]>;
  createVaccination(vaccination: NewVaccination): Promise<Vaccination>;
  getVaccinationsDueWithin(days: number): Promise<Vaccination[]>;

  // Outbreaks
  getOutbreaks(): Promise<Outbreak[]>;
  createOutbreak(outbreak: NewOutbreak): Promise<Outbreak>;
  updateOutbreakStatus(id: number, status: string): Promise<Outbreak | undefined>;

  // Billings
  getBillings(): Promise<BillWithItems[]>;
  getBilling(id: number): Promise<BillWithItems | undefined>;
  createBilling(bill: BillingDraft, items: BillItemInput[]): Promise<BillWithItems>;
  updateBillingStatus(id: number, status: string): Promise<BillWithItems | undefined>;

  // Notifications
  getPendingNotifications(): Promise<Notification[]>;
  createNotification(notification: NewNotification): Promise<Notification>;
  markNotificationRead(id: number): Promise<Notification | undefined>;

  // Owner messages (WhatsApp outbox)
  getOwnerMessages(): Promise<OwnerMessage[]>;
  createOwnerMessage(message: NewOwnerMessage): Promise<OwnerMessage>;
  getOwnerMessageByDedupeKey(key: string): Promise<OwnerMessage | undefined>;
  markOwnerMessageSent(id: number): Promise<OwnerMessage | undefined>;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/**
 * Predicts when an inventory item will run out, based on consumption since
 * the stock was last (re)filled. Falls back to an assumed consumption rate
 * when no consumption has been recorded yet.
 */
export function computeInventoryForecast(item: InventoryItem): InventoryForecast {
  const initialStock = item.initialStock ?? item.quantity;
  const consumed = Math.max(0, initialStock - item.quantity);

  const lastUpdated = item.lastUpdated ? new Date(item.lastUpdated) : new Date();
  const daysElapsed = Math.max(
    1,
    Math.floor((Date.now() - lastUpdated.getTime()) / (1000 * 60 * 60 * 24)),
  );

  // If nothing consumed yet, assume ~2 units/day as a conservative default.
  const dailyConsumption = consumed > 0 ? consumed / daysElapsed : 2;

  const predictedDaysRemaining = Math.max(0, Math.floor(item.quantity / Math.max(0.25, dailyConsumption)));

  const depletionDate = new Date();
  depletionDate.setDate(depletionDate.getDate() + predictedDaysRemaining);

  let status: InventoryForecast["status"] = "OK";
  if (predictedDaysRemaining <= item.minStockLevel) status = "CRITICAL";
  else if (predictedDaysRemaining <= item.minStockLevel * 2) status = "LOW";

  return {
    itemId: item.id,
    itemName: item.itemName,
    quantity: item.quantity,
    currentStock: item.currentStock,
    dailyConsumption: Math.round(dailyConsumption * 10) / 10,
    predictedDaysRemaining,
    predictedEmptyDate: depletionDate.toISOString().split("T")[0],
    status,
  };
}

// ---------------------------------------------------------------------------
// PostgreSQL-backed storage
// ---------------------------------------------------------------------------

export class DatabaseStorage implements IStorage {
  // --- Animals ---
  async getAnimals(): Promise<Animal[]> {
    return await db!.select().from(animals).orderBy(asc(animals.name));
  }

  async getAnimal(id: number): Promise<Animal | undefined> {
    const [animal] = await db!.select().from(animals).where(eq(animals.id, id));
    return animal;
  }

  async createAnimal(insertAnimal: NewAnimal): Promise<Animal> {
    const [animal] = await db!.insert(animals).values(insertAnimal).returning();
    return animal;
  }

  // --- Appointments ---
  async getAppointments(): Promise<Appointment[]> {
    return await db!.select().from(appointments).orderBy(desc(appointments.appointmentDate));
  }

  async createAppointment(insert: NewAppointment): Promise<Appointment> {
    const [app] = await db!.insert(appointments).values(insert).returning();
    return app;
  }

  async updateAppointmentStatus(id: number, status: string): Promise<Appointment | undefined> {
    const [app] = await db!
      .update(appointments)
      .set({ status })
      .where(eq(appointments.id, id))
      .returning();
    return app;
  }

  // --- Inventory ---
  async getInventory(): Promise<InventoryItem[]> {
    return await db!.select().from(inventory).orderBy(asc(inventory.itemName));
  }

  async getInventoryItem(id: number): Promise<InventoryItem | undefined> {
    const [item] = await db!.select().from(inventory).where(eq(inventory.id, id));
    return item;
  }

  async createInventoryItem(item: NewInventoryItem): Promise<InventoryItem> {
    const [newItem] = await db!.insert(inventory).values(item).returning();
    // Alert when a brand-new item is already below its low-stock threshold.
    if (newItem.quantity <= newItem.lowStockThreshold) {
      await this.createNotification({
        type: "stock",
        title: "Low Stock Alert",
        message: `${newItem.itemName} was added below the low-stock threshold (${newItem.quantity} ${newItem.unit} remaining).`,
        targetDate: new Date(),
      });
    }
    return newItem;
  }

  async deductStock(id: number, amount: number): Promise<InventoryItem> {
    const existing = await this.getInventoryItem(id);
    if (!existing) throw new Error("Inventory item not found");
    if (amount <= 0) throw new Error("Deduction amount must be a positive number");
    if (existing.quantity - amount < 0) throw new Error(`Cannot deduct ${amount}: only ${existing.quantity} in stock`);

    const [item] = await db!
      .update(inventory)
      .set({
        quantity: sql`${inventory.quantity} - ${amount}`,
        currentStock: sql`${inventory.currentStock} - ${amount}`,
        lastUpdated: new Date(),
      })
      .where(eq(inventory.id, id))
      .returning();

    // Alert only when this deduction crosses the threshold (no spam).
    const wasAboveThreshold = existing.quantity > existing.lowStockThreshold;
    if (wasAboveThreshold && item.quantity <= item.lowStockThreshold) {
      await this.createNotification({
        type: "stock",
        title: "Low Stock Alert",
        message: `${item.itemName} is running low (${item.quantity} ${item.unit} remaining).`,
        targetDate: new Date(),
      });
    }
    return item;
  }

  // --- Visits ---
  async getVisitRecords(animalId?: number): Promise<VisitRecord[]> {
    if (animalId) {
      return await db!
        .select()
        .from(visitRecords)
        .where(eq(visitRecords.animalId, animalId))
        .orderBy(desc(visitRecords.visitDate));
    }
    return await db!.select().from(visitRecords).orderBy(desc(visitRecords.visitDate));
  }

  async createVisitRecord(insert: NewVisitRecord): Promise<VisitRecord> {
    const [rec] = await db!.insert(visitRecords).values(insert).returning();
    return rec;
  }

  // --- Vaccinations ---
  async getVaccinations(animalId?: number): Promise<Vaccination[]> {
    if (animalId) {
      return await db!
        .select()
        .from(vaccinations)
        .where(eq(vaccinations.animalId, animalId))
        .orderBy(desc(vaccinations.dateAdministered));
    }
    return await db!.select().from(vaccinations).orderBy(desc(vaccinations.dateAdministered));
  }

  async createVaccination(insert: NewVaccination): Promise<Vaccination> {
    const [vax] = await db!.insert(vaccinations).values(insert).returning();
    return vax;
  }

  async getVaccinationsDueWithin(days: number): Promise<Vaccination[]> {
    const from = new Date();
    const to = new Date();
    to.setDate(to.getDate() + days);
    return await db!
      .select()
      .from(vaccinations)
      .where(and(gte(vaccinations.nextDueDate, from), lte(vaccinations.nextDueDate, to)));
  }

  // --- Outbreaks ---
  async getOutbreaks(): Promise<Outbreak[]> {
    return await db!.select().from(outbreaks).orderBy(desc(outbreaks.reportedDate));
  }

  async createOutbreak(insert: NewOutbreak): Promise<Outbreak> {
    const [out] = await db!.insert(outbreaks).values(insert).returning();
    return out;
  }

  async updateOutbreakStatus(id: number, status: string): Promise<Outbreak | undefined> {
    const [out] = await db!
      .update(outbreaks)
      .set({ status })
      .where(eq(outbreaks.id, id))
      .returning();
    return out;
  }

  // --- Billings ---
  async getBillings(): Promise<BillWithItems[]> {
    const rows = await db!.select().from(billings).orderBy(desc(billings.createdAt));
    return Promise.all(rows.map((row) => this.withItems(row)));
  }

  async getBilling(id: number): Promise<BillWithItems | undefined> {
    const [bill] = await db!.select().from(billings).where(eq(billings.id, id));
    return bill ? this.withItems(bill) : undefined;
  }

  async createBilling(insert: BillingDraft, items: BillItemInput[]): Promise<BillWithItems> {
    const total = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const [bill] = await db!
      .insert(billings)
      .values({ ...insert, totalAmount: total.toFixed(2), status: insert.status ?? "unpaid" })
      .returning();

    const savedItems = await db!
      .insert(billItems)
      .values(
        items.map((item) => ({
          billId: bill.id,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toFixed(2),
        })),
      )
      .returning();

    return { ...bill, items: savedItems };
  }

  async updateBillingStatus(id: number, status: string): Promise<BillWithItems | undefined> {
    const [bill] = await db!.update(billings).set({ status }).where(eq(billings.id, id)).returning();
    return bill ? this.withItems(bill) : undefined;
  }

  private async withItems(bill: Billing): Promise<BillWithItems> {
    const items = await db!.select().from(billItems).where(eq(billItems.billId, bill.id));
    return { ...bill, items: items.sort((a, b) => a.id - b.id) };
  }

  // --- Notifications ---
  async getPendingNotifications(): Promise<Notification[]> {
    return await db!
      .select()
      .from(notifications)
      .where(eq(notifications.isRead, false))
      .orderBy(asc(notifications.targetDate));
  }

  async createNotification(insert: NewNotification): Promise<Notification> {
    const [notif] = await db!
      .insert(notifications)
      .values({ ...insert, isRead: insert.isRead ?? false })
      .returning();
    return notif;
  }

  async markNotificationRead(id: number): Promise<Notification | undefined> {
    const [notif] = await db!
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id))
      .returning();
    return notif;
  }

  // --- Owner messages ---
  async getOwnerMessages(): Promise<OwnerMessage[]> {
    return await db!.select().from(ownerMessages).orderBy(desc(ownerMessages.createdAt)).limit(200);
  }

  async createOwnerMessage(insert: NewOwnerMessage): Promise<OwnerMessage> {
    const [msg] = await db!
      .insert(ownerMessages)
      .values({ ...insert, status: insert.status ?? "draft" })
      .returning();
    return msg;
  }

  async getOwnerMessageByDedupeKey(key: string): Promise<OwnerMessage | undefined> {
    const [msg] = await db!.select().from(ownerMessages).where(eq(ownerMessages.dedupeKey, key));
    return msg;
  }

  async markOwnerMessageSent(id: number): Promise<OwnerMessage | undefined> {
    const [msg] = await db!
      .update(ownerMessages)
      .set({ status: "sent", sentAt: new Date() })
      .where(eq(ownerMessages.id, id))
      .returning();
    return msg;
  }
}

// ---------------------------------------------------------------------------
// In-memory storage (zero-config demo mode)
// ---------------------------------------------------------------------------

const daysFromNow = (days: number): Date => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
};

export class MemStorage implements IStorage {
  private animals: Animal[] = [];
  private appointments: Appointment[] = [];
  private inventory: InventoryItem[] = [];
  private visits: VisitRecord[] = [];
  private vaccinations: Vaccination[] = [];
  private outbreakList: Outbreak[] = [];
  private billList: Billing[] = [];
  private billItemList: BillItem[] = [];
  private notificationList: Notification[] = [];
  private ownerMessageList: OwnerMessage[] = [];
  private nextId = 1;
  private readonly createdAt = new Date();

  constructor(seed = true) {
    if (seed) this.seed();
  }

  private id(): number {
    return this.nextId++;
  }

  private seed() {
    const base = this.createdAt;

    // --- Animals ---
    this.animals.push(
      { id: this.id(), name: "Bholi", species: "cow", breed: "Sahiwal", age: 5, ownerName: "Muhammad Aslam", ownerContact: "+92 300 1234567", location: "Punjab" },
      { id: this.id(), name: "Rani", species: "buffalo", breed: "Nili-Ravi", age: 4, ownerName: "Fatima Bibi", ownerContact: "+92 301 7654321", location: "Punjab" },
      { id: this.id(), name: "Simba", species: "dog", breed: "German Shepherd", age: 3, ownerName: "Ali Khan", ownerContact: "+92 321 9876543", location: "Islamabad" },
      { id: this.id(), name: "Mano", species: "cat", breed: "Persian", age: 2, ownerName: "Sana Ahmed", ownerContact: "+92 333 4567890", location: "Karachi" },
      { id: this.id(), name: "Bakra 12", species: "goat", breed: "Beetal", age: 1, ownerName: "Hassan Raza", ownerContact: "+92 345 1122334", location: "KPK" },
    );

    // --- Visits ---
    this.visits.push(
      { id: this.id(), animalId: 1, visitDate: daysFromNow(-10), symptoms: "Reduced appetite, salivation", diagnosis: "Foot and Mouth Disease (suspected)", treatment: "Supportive care, antiseptic mouth wash", medications: "Meloxicam, B-complex", veterinarianName: "Dr. Naeem", notes: "Isolate animal; recheck in 7 days" },
      { id: this.id(), animalId: 3, visitDate: daysFromNow(-5), symptoms: "Limping on front-left paw", diagnosis: "Minor paw injury", treatment: "Wound cleaning, bandage", medications: "Antibiotic spray", veterinarianName: "Dr. Ayesha", notes: "Owner advised to limit activity" },
      { id: this.id(), animalId: 2, visitDate: daysFromNow(-2), symptoms: "Fever, drop in milk yield", diagnosis: "Tick fever (suspected)", treatment: "Antipyretic, fluid therapy", medications: "Oxytetracycline (antibiotic)", veterinarianName: "Dr. Naeem", notes: "Monitor temperature daily" },
    );

    // --- Vaccinations ---
    this.vaccinations.push(
      { id: this.id(), animalId: 1, vaccineName: "FMD Vaccine", dateAdministered: daysFromNow(-170), nextDueDate: daysFromNow(-3), administeredBy: "Dr. Naeem" },
      { id: this.id(), animalId: 2, vaccineName: "HS Vaccine", dateAdministered: daysFromNow(-90), nextDueDate: daysFromNow(5), administeredBy: "Dr. Ayesha" },
      { id: this.id(), animalId: 3, vaccineName: "Rabies Vaccine", dateAdministered: daysFromNow(-30), nextDueDate: daysFromNow(335), administeredBy: "Dr. Ayesha" },
    );

    // --- Inventory ---
    const stockedAt = new Date(base.getTime() - 30 * 24 * 60 * 60 * 1000); // 30 days ago
    this.inventory.push(
      { id: this.id(), itemName: "Oxytetracycline Injection", category: "Medicine", currentStock: 45, unit: "vials", minStockLevel: 10, lastUpdated: stockedAt, cost: "350.00", quantity: 45, lowStockThreshold: 10, initialStock: 60 },
      { id: this.id(), itemName: "FMD Vaccine", category: "Vaccine", currentStock: 8, unit: "doses", minStockLevel: 15, lastUpdated: stockedAt, cost: "520.00", quantity: 8, lowStockThreshold: 15, initialStock: 50 },
      { id: this.id(), itemName: "Syringes 10ml", category: "Equipment", currentStock: 200, unit: "pcs", minStockLevel: 50, lastUpdated: stockedAt, cost: "25.00", quantity: 200, lowStockThreshold: 50, initialStock: 500 },
      { id: this.id(), itemName: "Ivermectin Pour-On", category: "Medicine", currentStock: 32, unit: "bottles", minStockLevel: 12, lastUpdated: stockedAt, cost: "890.00", quantity: 32, lowStockThreshold: 12, initialStock: 40 },
    );

    // --- Appointments ---
    const todayAt = (h: number) => {
      const d = new Date();
      d.setHours(h, 0, 0, 0);
      return d;
    };
    this.appointments.push(
      { id: this.id(), animalId: 2, ownerName: "Fatima Bibi", appointmentDate: todayAt(11), reason: "Follow-up: tick fever", status: "scheduled" },
      { id: this.id(), animalId: 5, ownerName: "Hassan Raza", appointmentDate: daysFromNow(1), reason: "Deworming", status: "scheduled" },
      { id: this.id(), animalId: 3, ownerName: "Ali Khan", appointmentDate: daysFromNow(-1), reason: "Bandage change", status: "completed" },
    );

    // --- Outbreaks ---
    this.outbreakList.push(
      { id: this.id(), diseaseName: "Foot and Mouth Disease", location: "Lahore District", province: "Punjab", geoCoordinates: "31.5204° N, 74.3587° E", advisory: "Restrict animal movement; vaccinate healthy stock", status: "active", reportedDate: daysFromNow(-6), affectedCount: 24 },
      { id: this.id(), diseaseName: "Lumpy Skin Disease", location: "Kasur", province: "Punjab", geoCoordinates: "31.1187° N, 73.9973° E", advisory: "Vector control and isolation advised", status: "contained", reportedDate: daysFromNow(-20), affectedCount: 11 },
    );

    // --- Notifications ---
    this.notificationList.push(
      { id: this.id(), type: "vaccine", title: "Vaccination Due", message: "Bholi (Cow #1) needs FMD Vaccine booster", targetDate: daysFromNow(-3), isRead: false },
      { id: this.id(), type: "stock", title: "Low Stock Alert", message: "FMD Vaccine is running low (8 doses remaining).", targetDate: new Date(), isRead: false },
    );

    // --- Bills (one paid, one unpaid so the dashboard alert is visible) ---
    const paidBill: Billing = { id: this.id(), visitId: 3, ownerName: "Ali Khan", description: "Paw injury treatment", totalAmount: "1500.00", status: "paid", createdAt: daysFromNow(-1) };
    const unpaidBill: Billing = { id: this.id(), visitId: 2, ownerName: "Fatima Bibi", description: "Tick fever follow-up", totalAmount: "2350.00", status: "unpaid", createdAt: daysFromNow(0) };
    this.billList.push(paidBill, unpaidBill);
    this.billItemList.push(
      { id: this.id(), billId: paidBill.id, description: "Wound cleaning and bandage", quantity: 1, unitPrice: "800.00" },
      { id: this.id(), billId: paidBill.id, description: "Antibiotic spray", quantity: 1, unitPrice: "450.00" },
      { id: this.id(), billId: paidBill.id, description: "Consultation", quantity: 1, unitPrice: "250.00" },
      { id: this.id(), billId: unpaidBill.id, description: "Oxytetracycline injection", quantity: 2, unitPrice: "350.00" },
      { id: this.id(), billId: unpaidBill.id, description: "IV fluids", quantity: 1, unitPrice: "1200.00" },
      { id: this.id(), billId: unpaidBill.id, description: "Consultation", quantity: 1, unitPrice: "250.00" },
    );

    // --- Owner messages (WhatsApp outbox drafts) ---
    this.ownerMessageList.push(
      { id: this.id(), animalId: 2, ownerName: "Fatima Bibi", phone: "+92 301 7654321", type: "appointment", message: "یاد دہانی: آپ کے جانور کی اپائنٹمنٹ کل سوالی حوالے آج 11 بجے مقرر ہے۔ براہ کرم وقت پر پہنچیں۔ - VetFlow", status: "draft", dedupeKey: `owner-apt-2`, createdAt: this.createdAt, sentAt: null },
      { id: this.id(), animalId: 1, ownerName: "Muhammad Aslam", phone: "+92 300 1234567", type: "vaccination", message: "محترم محمد عصلم، آپ کے جانور 'بھولی' کی FMD ویکسین کی اگلی خوراک اس ہفتے مقرر ہے۔ براہ کرم اپائنٹمنٹ کروائیں۔ - VetFlow", status: "draft", dedupeKey: "owner-vax-1", createdAt: this.createdAt, sentAt: null },
    );
  }

  // --- Animals ---
  async getAnimals(): Promise<Animal[]> {
    return [...this.animals].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getAnimal(id: number): Promise<Animal | undefined> {
    return this.animals.find((a) => a.id === id);
  }

  async createAnimal(insert: NewAnimal): Promise<Animal> {
    const animal: Animal = {
      ...insert,
      breed: insert.breed ?? null,
      age: insert.age ?? null,
      ownerContact: insert.ownerContact ?? null,
      location: insert.location ?? null,
      id: this.id(),
    };
    this.animals.push(animal);
    return animal;
  }

  // --- Appointments ---
  async getAppointments(): Promise<Appointment[]> {
    return [...this.appointments].sort(
      (a, b) => new Date(b.appointmentDate).getTime() - new Date(a.appointmentDate).getTime(),
    );
  }

  async createAppointment(insert: NewAppointment): Promise<Appointment> {
    const appointment: Appointment = {
      status: "scheduled",
      ...insert,
      animalId: insert.animalId ?? null,
      id: this.id(),
    };
    this.appointments.push(appointment);
    return appointment;
  }

  async updateAppointmentStatus(id: number, status: string): Promise<Appointment | undefined> {
    const appointment = this.appointments.find((a) => a.id === id);
    if (appointment) appointment.status = status;
    return appointment;
  }

  // --- Inventory ---
  async getInventory(): Promise<InventoryItem[]> {
    return [...this.inventory].sort((a, b) => a.itemName.localeCompare(b.itemName));
  }

  async getInventoryItem(id: number): Promise<InventoryItem | undefined> {
    return this.inventory.find((i) => i.id === id);
  }

  async createInventoryItem(item: NewInventoryItem): Promise<InventoryItem> {
    const created: InventoryItem = {
      ...item,
      category: item.category ?? null,
      unit: item.unit ?? "pcs",
      quantity: item.quantity ?? 0,
      lowStockThreshold: item.lowStockThreshold ?? 10,
      minStockLevel: item.minStockLevel ?? 5,
      initialStock: item.initialStock ?? item.quantity ?? 0,
      currentStock: item.currentStock ?? item.quantity ?? 0,
      lastUpdated: item.lastUpdated ?? new Date(),
      id: this.id(),
    };
    this.inventory.push(created);
    if (created.quantity <= created.lowStockThreshold) {
      await this.createNotification({
        type: "stock",
        title: "Low Stock Alert",
        message: `${created.itemName} was added below the low-stock threshold (${created.quantity} ${created.unit} remaining).`,
        targetDate: new Date(),
      });
    }
    return created;
  }

  async deductStock(id: number, amount: number): Promise<InventoryItem> {
    const item = await this.getInventoryItem(id);
    if (!item) throw new Error("Inventory item not found");
    if (amount <= 0) throw new Error("Deduction amount must be a positive number");
    if (item.quantity - amount < 0) throw new Error(`Cannot deduct ${amount}: only ${item.quantity} in stock`);

    const wasAbove = item.quantity > item.lowStockThreshold;
    item.quantity -= amount;
    item.currentStock -= amount;
    item.lastUpdated = new Date();

    if (item.quantity <= item.lowStockThreshold && wasAbove) {
      await this.createNotification({
        type: "stock",
        title: "Low Stock Alert",
        message: `${item.itemName} is running low (${item.quantity} ${item.unit} remaining).`,
        targetDate: new Date(),
      });
    }
    return item;
  }

  // --- Visits ---
  async getVisitRecords(animalId?: number): Promise<VisitRecord[]> {
    const rows = animalId ? this.visits.filter((v) => v.animalId === animalId) : this.visits;
    return [...rows].sort(
      (a, b) => new Date(b.visitDate).getTime() - new Date(a.visitDate).getTime(),
    );
  }

  async createVisitRecord(insert: NewVisitRecord): Promise<VisitRecord> {
    const record: VisitRecord = {
      ...insert,
      symptoms: insert.symptoms ?? null,
      medications: insert.medications ?? null,
      veterinarianName: insert.veterinarianName ?? null,
      notes: insert.notes ?? null,
      visitDate: insert.visitDate ?? new Date(),
      id: this.id(),
    };
    this.visits.push(record);
    return record;
  }

  // --- Vaccinations ---
  async getVaccinations(animalId?: number): Promise<Vaccination[]> {
    const rows = animalId ? this.vaccinations.filter((v) => v.animalId === animalId) : this.vaccinations;
    return [...rows].sort(
      (a, b) => new Date(b.dateAdministered).getTime() - new Date(a.dateAdministered).getTime(),
    );
  }

  async createVaccination(insert: NewVaccination): Promise<Vaccination> {
    const vaccination: Vaccination = {
      ...insert,
      nextDueDate: insert.nextDueDate ?? null,
      administeredBy: insert.administeredBy ?? null,
      dateAdministered: insert.dateAdministered ?? new Date(),
      id: this.id(),
    };
    this.vaccinations.push(vaccination);
    return vaccination;
  }

  async getVaccinationsDueWithin(days: number): Promise<Vaccination[]> {
    const from = new Date();
    const to = daysFromNow(days);
    return this.vaccinations.filter((v) => {
      if (!v.nextDueDate) return false;
      const due = new Date(v.nextDueDate);
      return due >= from && due <= to;
    });
  }

  // --- Outbreaks ---
  async getOutbreaks(): Promise<Outbreak[]> {
    return [...this.outbreakList].sort(
      (a, b) => new Date(b.reportedDate).getTime() - new Date(a.reportedDate).getTime(),
    );
  }

  async createOutbreak(insert: NewOutbreak): Promise<Outbreak> {
    const outbreak: Outbreak = {
      ...insert,
      province: insert.province ?? null,
      geoCoordinates: insert.geoCoordinates ?? null,
      advisory: insert.advisory ?? null,
      affectedCount: insert.affectedCount ?? 0,
      reportedDate: insert.reportedDate ?? new Date(),
      id: this.id(),
    };
    this.outbreakList.push(outbreak);
    return outbreak;
  }

  async updateOutbreakStatus(id: number, status: string): Promise<Outbreak | undefined> {
    const outbreak = this.outbreakList.find((o) => o.id === id);
    if (outbreak) outbreak.status = status;
    return outbreak;
  }

  // --- Billings ---
  async getBillings(): Promise<BillWithItems[]> {
    return [...this.billList]
      .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
      .map((bill) => this.withItems(bill));
  }

  async getBilling(id: number): Promise<BillWithItems | undefined> {
    const bill = this.billList.find((b) => b.id === id);
    return bill ? this.withItems(bill) : undefined;
  }

  async createBilling(insert: BillingDraft, items: BillItemInput[]): Promise<BillWithItems> {
    const total = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const bill: Billing = {
      status: "unpaid",
      createdAt: new Date(),
      ...insert,
      totalAmount: total.toFixed(2),
      id: this.id(),
    } as Billing;
    this.billList.push(bill);
    const savedItems: BillItem[] = items.map((item) => ({
      id: this.id(),
      billId: bill.id,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice.toFixed(2),
    }));
    this.billItemList.push(...savedItems);
    return this.withItems(bill);
  }

  async updateBillingStatus(id: number, status: string): Promise<BillWithItems | undefined> {
    const bill = this.billList.find((b) => b.id === id);
    if (!bill) return undefined;
    bill.status = status;
    return this.withItems(bill);
  }

  private withItems(bill: Billing): BillWithItems {
    return {
      ...bill,
      items: this.billItemList.filter((i) => i.billId === bill.id).sort((a, b) => a.id - b.id),
    };
  }

  // --- Notifications ---
  async getPendingNotifications(): Promise<Notification[]> {
    return this.notificationList
      .filter((n) => !n.isRead)
      .sort(
        (a, b) => new Date(a.targetDate).getTime() - new Date(b.targetDate).getTime(),
      );
  }

  async createNotification(insert: NewNotification): Promise<Notification> {
    const notification: Notification = {
      ...insert,
      isRead: insert.isRead ?? false,
      message: insert.message ?? null,
      id: this.id(),
    };
    this.notificationList.push(notification);
    return notification;
  }

  async markNotificationRead(id: number): Promise<Notification | undefined> {
    const notification = this.notificationList.find((n) => n.id === id);
    if (notification) notification.isRead = true;
    return notification;
  }

  // --- Owner messages ---
  async getOwnerMessages(): Promise<OwnerMessage[]> {
    return [...this.ownerMessageList].sort(
      (a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
    );
  }

  async createOwnerMessage(insert: NewOwnerMessage): Promise<OwnerMessage> {
    const message: OwnerMessage = {
      animalId: null,
      ownerName: null,
      status: "draft",
      dedupeKey: null,
      createdAt: new Date(),
      sentAt: null,
      ...insert,
      id: this.id(),
    };
    this.ownerMessageList.push(message);
    return message;
  }

  async getOwnerMessageByDedupeKey(key: string): Promise<OwnerMessage | undefined> {
    return this.ownerMessageList.find((m) => m.dedupeKey === key);
  }

  async markOwnerMessageSent(id: number): Promise<OwnerMessage | undefined> {
    const message = this.ownerMessageList.find((m) => m.id === id);
    if (!message) return undefined;
    message.status = "sent";
    message.sentAt = new Date();
    return message;
  }
}

// ---------------------------------------------------------------------------
// Storage selection
// ---------------------------------------------------------------------------

/**
 * The active storage instance. Chosen once at boot by initStorage(); module
 * bindings are live so route handlers always see the selected implementation.
 */
export let storage: IStorage;

/** The mode actually in effect after initStorage() ran. */
export let storageMode: "postgres" | "in-memory" = "in-memory";

/**
 * Chooses the storage implementation at boot:
 *
 * 1. DATABASE_URL missing/not a PostgreSQL URL  -> in-memory demo mode
 * 2. Database unreachable                       -> in-memory mode + warning
 * 3. Database reachable but schema missing      -> schema auto-created, PostgreSQL mode
 * 4. Database reachable with schema             -> PostgreSQL mode
 *
 * This guarantees the app always starts in a working state.
 */
export async function initStorage(): Promise<IStorage> {
  if (hasDatabase && pool) {
    const reachable = await pingDatabase();
    if (reachable) {
      await ensureSchema(pool);
      storage = new DatabaseStorage();
      storageMode = "postgres";
      console.log("🗄️  Storage: PostgreSQL (persistent)");
      return storage;
    }
    console.warn("⚠️  DATABASE_URL is set but the database is unreachable — using in-memory storage.");
  }

  storage = new MemStorage();
  storageMode = "in-memory";
  console.log("🗄️  Storage: in-memory (set a reachable DATABASE_URL for persistence)");
  return storage;
}

/**
 * Applies the schema on first boot against a fresh database so a brand-new
 * PostgreSQL URL works out of the box (idempotent, mirrors npm run db:init).
 */
async function ensureSchema(pool: NonNullable<typeof import("./db").pool>) {
  try {
    const result = await pool.query(
      "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'animals'",
    );
    if (result.rowCount === 0) {
      const { SCHEMA_SQL } = await import("./schema-sql");
      console.log("🛠️  Empty database detected — creating schema…");
      await pool.query(SCHEMA_SQL);
      console.log("✅ Schema created.");
    }
  } catch (err) {
    console.warn("⚠️  Could not verify/create database schema:", (err as Error).message);
  }
}
