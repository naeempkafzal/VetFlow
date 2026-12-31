import {
  appointments,
  billings,
  billItems,
  billPayments,
  inventory,
  notifications,
  ownerMessages,
  outbreaks,
  owners,
  visitAttachments,
  visitRecords,
  animals,
  vaccinations,
  vaccineProtocols,
  type Animal,
  type Appointment,
  type BillItem,
  type BillPayment,
  type Billing,
  type InventoryItem,
  type Notification,
  type Outbreak,
  type Owner,
  type OwnerMessage,
  type Vaccination,
  type VaccineProtocol,
  type VisitAttachment,
  type VisitRecord,
} from "@shared/schema";
import { eq, asc, desc, sql, and, gte, lte } from "drizzle-orm";
import { db, pool, hasDatabase, pingDatabase } from "./db";
import {
  balanceDue,
  computeBillStatus,
  formatBillNumber,
  normalizePkPhone,
  money,
} from "@shared/format";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NewAnimal = typeof animals.$inferInsert;
export type NewAppointment = typeof appointments.$inferInsert;
export type NewInventoryItem = typeof inventory.$inferInsert;
export type NewVisitRecord = typeof visitRecords.$inferInsert;
export type NewVisitAttachment = typeof visitAttachments.$inferInsert;
export type NewVaccination = typeof vaccinations.$inferInsert;
export type NewVaccineProtocol = typeof vaccineProtocols.$inferInsert;
export type NewOutbreak = typeof outbreaks.$inferInsert;
export type NewOwner = typeof owners.$inferInsert;
export type NewBilling = typeof billings.$inferInsert;
export type NewBillPayment = typeof billPayments.$inferInsert;
export type NewNotification = typeof notifications.$inferInsert;
export type NewOwnerMessage = typeof ownerMessages.$inferInsert;

/**
 * Input line item for creating a bill. The total is computed server-side;
 * `inventoryItemId` + `unitFactor` drive the automatic stock deduction
 * (deducted units = quantity × unitFactor).
 */
export interface BillItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
  inventoryItemId?: number | null;
  unitFactor?: number | null;
}

/** A billing with its line items and payment ledger, plus computed fields. */
export interface BillWithItems extends Billing {
  items: BillItem[];
  payments: BillPayment[];
  balanceDue: string;
  billNumber: string;
}

/** Bill creation input — the total is always computed server-side. */
export type BillingDraft = Omit<NewBilling, "totalAmount" | "amountPaid" | "status">;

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
  // Owners
  getOwners(): Promise<Owner[]>;
  getOwner(id: number): Promise<Owner | undefined>;
  createOwner(owner: NewOwner): Promise<Owner>;
  findOwnerByName(name: string): Promise<Owner | undefined>;
  findOrCreateOwner(name: string, phone?: string | null, area?: string | null): Promise<Owner>;
  resolveOwnerContact(ownerId?: number | null, ownerName?: string | null, visitId?: number | null): Promise<string | null>;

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
  getVisitRecord(id: number): Promise<VisitRecord | undefined>;
  createVisitRecord(record: NewVisitRecord): Promise<VisitRecord>;

  // Visit attachments
  createVisitAttachment(visitId: number, attachment: Omit<NewVisitAttachment, "visitId">): Promise<VisitAttachment>;
  getVisitAttachments(visitId: number): Promise<VisitAttachment[]>;

  // Vaccinations
  getVaccinations(animalId?: number): Promise<Vaccination[]>;
  createVaccination(vaccination: NewVaccination): Promise<Vaccination>;
  getVaccinationsDueWithin(days: number): Promise<Vaccination[]>;

  // Vaccine protocols
  getVaccineProtocols(): Promise<VaccineProtocol[]>;
  getVaccineProtocol(id: number): Promise<VaccineProtocol | undefined>;
  createVaccineProtocol(protocol: NewVaccineProtocol): Promise<VaccineProtocol>;

  // Outbreaks
  getOutbreaks(): Promise<Outbreak[]>;
  createOutbreak(outbreak: NewOutbreak): Promise<Outbreak>;
  updateOutbreakStatus(id: number, status: string): Promise<Outbreak | undefined>;

  // Billings (ledger)
  getBillings(): Promise<BillWithItems[]>;
  getBilling(id: number): Promise<BillWithItems | undefined>;
  createBilling(bill: BillingDraft, items: BillItemInput[]): Promise<BillWithItems>;
  updateBillingStatus(id: number, status: string, method?: string): Promise<BillWithItems | undefined>;
  addBillPayment(id: number, amount: number, method: string): Promise<BillWithItems | undefined>;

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

/** Starter protocol templates seeded into every empty install. */
export const DEFAULT_VACCINE_PROTOCOLS: NewVaccineProtocol[] = [
  { name: "Rabies Vaccine", species: "dog, cat", doseIntervalDays: 0, totalDoses: 1, boosterIntervalDays: 365, notes: "First dose at 12 weeks; annual booster." },
  { name: "DHPP Puppy Series", species: "dog", doseIntervalDays: 21, totalDoses: 3, boosterIntervalDays: 365, notes: "Core series every 3 weeks (6/10/14 weeks); annual booster after final dose." },
  { name: "FMD Vaccine", species: "cattle, buffalo", doseIntervalDays: 0, totalDoses: 1, boosterIntervalDays: 180, notes: "Biannual booster in endemic areas." },
  { name: "HS Vaccine (Hemorrhagic Septicemia)", species: "cattle, buffalo", doseIntervalDays: 0, totalDoses: 1, boosterIntervalDays: 365, notes: "Annual; pre-monsoon dosing advised." },
  { name: "LSD Vaccine (Lumpy Skin Disease)", species: "cattle, buffalo", doseIntervalDays: 0, totalDoses: 1, boosterIntervalDays: 365, notes: "Annual." },
];

/** Recomputes the stored status from ledger amounts (never trust stale values). */
function syncBillStatus(bill: Billing): Billing {
  return {
    ...bill,
    status: computeBillStatus(bill.totalAmount, bill.amountPaid, bill.voidedAt),
  };
}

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
  // --- Owners ---
  async getOwners(): Promise<Owner[]> {
    return await db!.select().from(owners).orderBy(asc(owners.name));
  }

  async getOwner(id: number): Promise<Owner | undefined> {
    const [owner] = await db!.select().from(owners).where(eq(owners.id, id));
    return owner;
  }

  async createOwner(insert: NewOwner): Promise<Owner> {
    const [owner] = await db!.insert(owners).values(insert).returning();
    return owner;
  }

  async findOwnerByName(name: string): Promise<Owner | undefined> {
    const all = await this.getOwners();
    const needle = name.trim().toLowerCase();
    return all.find((o) => o.name.trim().toLowerCase() === needle);
  }

  async findOrCreateOwner(name: string, phone?: string | null, area?: string | null): Promise<Owner> {
    const wanted = normalizePkPhone(phone);
    const all = await this.getOwners();
    if (wanted) {
      const byPhone = all.find((o) => normalizePkPhone(o.phone) === wanted);
      if (byPhone) return byPhone;
    }
    const needle = name.trim().toLowerCase();
    const byName = all.find((o) => o.name.trim().toLowerCase() === needle);
    if (byName) return byName;
    return await this.createOwner({ name: name.trim(), phone: phone ?? null, area: area ?? null });
  }

  async resolveOwnerContact(ownerId?: number | null, ownerName?: string | null, visitId?: number | null): Promise<string | null> {
    if (ownerId) {
      const owner = await this.getOwner(ownerId);
      if (owner?.phone) return owner.phone;
    }
    if (visitId) {
      const visit = await this.getVisitRecord(visitId);
      if (visit) {
        const animal = await this.getAnimal(visit.animalId);
        if (animal?.ownerContact) return animal.ownerContact;
      }
    }
    if (ownerName) {
      const owner = await this.findOwnerByName(ownerName);
      if (owner?.phone) return owner.phone;
      const all = await this.getAnimals();
      const animal = all.find((a) => (a.ownerName ?? "").trim().toLowerCase() === ownerName.trim().toLowerCase());
      if (animal?.ownerContact) return animal.ownerContact;
    }
    return null;
  }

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
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Deduction amount must be a positive integer");
    return await this.applyStockDeduction(id, amount, true);
  }

  /**
   * Deducts stock, clamping at zero (billing must never fail because stock
   * drifted). Creates a low-stock notification when the threshold is crossed.
   */
  private async applyStockDeduction(id: number, amount: number, requireAvailable = false): Promise<InventoryItem> {
    const existing = await this.getInventoryItem(id);
    if (!existing) throw new Error("Inventory item not found");

    const [item] = await db!
      .update(inventory)
      .set({
        quantity: requireAvailable ? sql`${inventory.quantity} - ${amount}` : sql`GREATEST(0, ${inventory.quantity} - ${Math.round(amount * 100) / 100})`,
        currentStock: requireAvailable ? sql`${inventory.currentStock} - ${amount}` : sql`GREATEST(0, ${inventory.currentStock} - ${Math.round(amount * 100) / 100})`,
        lastUpdated: new Date(),
      })
      .where(requireAvailable ? and(eq(inventory.id, id), gte(inventory.quantity, amount), gte(inventory.currentStock, amount)) : eq(inventory.id, id))
      .returning();

    if (!item) {
      const latest = await this.getInventoryItem(id);
      if (!latest) throw new Error("Inventory item not found");
      throw new Error(`Cannot deduct ${amount}: only ${Math.min(latest.quantity, latest.currentStock)} in stock`);
    }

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

  async getVisitRecord(id: number): Promise<VisitRecord | undefined> {
    const [record] = await db!.select().from(visitRecords).where(eq(visitRecords.id, id));
    return record;
  }

  async createVisitRecord(insert: NewVisitRecord): Promise<VisitRecord> {
    const [rec] = await db!.insert(visitRecords).values(insert).returning();
    return rec;
  }

  // --- Visit attachments ---
  async createVisitAttachment(visitId: number, attachment: Omit<NewVisitAttachment, "visitId">): Promise<VisitAttachment> {
    const [row] = await db!
      .insert(visitAttachments)
      .values({ ...attachment, visitId })
      .returning();
    return row;
  }

  async getVisitAttachments(visitId: number): Promise<VisitAttachment[]> {
    return await db!
      .select()
      .from(visitAttachments)
      .where(eq(visitAttachments.visitId, visitId))
      .orderBy(asc(visitAttachments.id));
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

  // --- Vaccine protocols ---
  async getVaccineProtocols(): Promise<VaccineProtocol[]> {
    return await db!.select().from(vaccineProtocols).orderBy(asc(vaccineProtocols.name));
  }

  async getVaccineProtocol(id: number): Promise<VaccineProtocol | undefined> {
    const [protocol] = await db!.select().from(vaccineProtocols).where(eq(vaccineProtocols.id, id));
    return protocol;
  }

  async createVaccineProtocol(insert: NewVaccineProtocol): Promise<VaccineProtocol> {
    const [protocol] = await db!.insert(vaccineProtocols).values(insert).returning();
    return protocol;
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

  // --- Billings (ledger) ---
  async getBillings(): Promise<BillWithItems[]> {
    const rows = await db!.select().from(billings).orderBy(desc(billings.createdAt));
    return Promise.all(rows.map((row) => this.withItems(row)));
  }

  async getBilling(id: number): Promise<BillWithItems | undefined> {
    const [bill] = await db!.select().from(billings).where(eq(billings.id, id));
    return bill ? this.withItems(bill) : undefined;
  }

  /**
   * Creates a bill AND, in the same transaction, deducts stock for every
   * line item linked to an inventory item (deducted units = qty × unitFactor).
   * The `stock_deducted` flag guards the operation: deduction happens exactly
   * once, inside the insert transaction — never on retries or re-reads.
   */
  async createBilling(insert: BillingDraft, items: BillItemInput[]): Promise<BillWithItems> {
    const total = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

    return db!.transaction(async (tx) => {
      const [bill] = await tx
        .insert(billings)
        .values({
          ...insert,
          totalAmount: total.toFixed(2),
          amountPaid: "0.00",
          status: "unpaid",
        })
        .returning();

      const savedItems = await tx
        .insert(billItems)
        .values(
          items.map((item) => ({
            billId: bill.id,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice.toFixed(2),
            inventoryItemId: item.inventoryItemId ?? null,
            unitFactor: (item.unitFactor ?? 1).toFixed(4),
          })),
        )
        .returning();

      // --- transactional stock auto-deduction (P1) ---
      let deductedAny = false;
      for (const item of items) {
        if (!item.inventoryItemId) continue;
        const [existing] = await tx.select().from(inventory).where(eq(inventory.id, item.inventoryItemId));
        if (!existing) {
          console.warn(`⚠️  Billing: inventory item #${item.inventoryItemId} not found — no stock deducted.`);
          continue;
        }
        const units = item.quantity * (item.unitFactor ?? 1);
        const [updated] = await tx
          .update(inventory)
          .set({
            quantity: sql`GREATEST(0, ${inventory.quantity} - ${Math.round(units * 100) / 100})`,
            currentStock: sql`GREATEST(0, ${inventory.currentStock} - ${Math.round(units * 100) / 100})`,
            lastUpdated: new Date(),
          })
          .where(eq(inventory.id, item.inventoryItemId))
          .returning();
        deductedAny = true;

        const wasAboveThreshold = existing.quantity > existing.lowStockThreshold;
        if (wasAboveThreshold && updated.quantity <= updated.lowStockThreshold) {
          await tx.insert(notifications).values({
            type: "stock",
            title: "Low Stock Alert",
            message: `${updated.itemName} is running low (${updated.quantity} ${updated.unit} remaining).`,
            targetDate: new Date(),
            isRead: false,
          });
        }
      }

      const [finalBill] = await tx
        .update(billings)
        .set({ stockDeducted: deductedAny })
        .where(eq(billings.id, bill.id))
        .returning();

      const payments = await tx.select().from(billPayments).where(eq(billPayments.billId, bill.id));
      return this.decorate(finalBill, savedItems.sort((a, b) => a.id - b.id), payments);
    });
  }

  async updateBillingStatus(id: number, status: string, method?: string): Promise<BillWithItems | undefined> {
    if (status === "paid") {
      const bill = await this.getBilling(id);
      if (!bill) return undefined;
      const remaining = balanceDue(bill.totalAmount, bill.amountPaid);
      if (remaining > 0.005) {
        return await this.addBillPayment(id, remaining, method || "cash");
      }
      return bill;
    }

    const row = await db!.transaction(async (tx) => {
      const [updated] = await tx.update(billings)
        .set(status === "void" ? { voidedAt: new Date() } : { voidedAt: null, amountPaid: "0.00", paymentMethod: null })
        .where(eq(billings.id, id))
        .returning();
      if (!updated) return undefined;
      if (status === "unpaid") {
        await tx.update(billPayments)
          .set({ voidedAt: new Date() })
          .where(and(eq(billPayments.billId, id), sql`${billPayments.voidedAt} IS NULL`));
      }
      return updated;
    });
    return row ? await this.getBilling(id) : undefined;
  }

  async addBillPayment(id: number, amount: number, method: string): Promise<BillWithItems | undefined> {
    return db!.transaction(async (tx) => {
      const [bill] = await tx.select().from(billings).where(eq(billings.id, id)).for("update");
      if (!bill) return undefined;
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment amount must be positive");
      if (bill.voidedAt) throw new Error("Cannot record payment on a voided bill");
      const paid = Number(bill.amountPaid);
      const total = Number(bill.totalAmount);
      const remaining = balanceDue(bill.totalAmount, bill.amountPaid);
      const cents = Math.round(amount * 100) / 100;
      if (!Number.isFinite(paid) || !Number.isFinite(total) || cents > remaining + 0.005) {
        throw new Error("Payment exceeds the balance due");
      }
      const newPaid = Math.min(total, paid + cents);
      await tx.insert(billPayments).values({ billId: id, amount: cents.toFixed(2), method });
      await tx
        .update(billings)
        .set({
          amountPaid: newPaid.toFixed(2),
          paymentMethod: method,
          voidedAt: null,
        })
        .where(eq(billings.id, id));

      const [row] = await tx.select().from(billings).where(eq(billings.id, id));
      const [status] = await tx
        .update(billings)
        .set({ status: computeBillStatus(row.totalAmount, row.amountPaid, row.voidedAt) })
        .where(eq(billings.id, id))
        .returning();

      const items = await tx.select().from(billItems).where(eq(billItems.billId, id));
      const payments = await tx.select().from(billPayments).where(eq(billPayments.billId, id));
      return this.decorate(status, items.sort((a, b) => a.id - b.id), payments);
    });
  }

  /** Attaches items + payments and computes balanceDue / billNumber / status. */
  private decorate(bill: Billing, items: BillItem[], payments: BillPayment[]): BillWithItems {
    const synced = syncBillStatus(bill);
    return {
      ...synced,
      items,
      payments: payments.sort((a, b) => a.id - b.id),
      balanceDue: money(balanceDue(bill.totalAmount, bill.amountPaid)),
      billNumber: formatBillNumber(bill.id),
    };
  }

  private async withItems(bill: Billing): Promise<BillWithItems> {
    const items = await db!.select().from(billItems).where(eq(billItems.billId, bill.id));
    const payments = await db!.select().from(billPayments).where(eq(billPayments.billId, bill.id));
    return this.decorate(bill, items.sort((a, b) => a.id - b.id), payments);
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
      .values({
        ...insert,
        status: insert.status ?? "draft",
        languageMode: insert.languageMode ?? "URDU_SCRIPT",
      })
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
  private attachments: VisitAttachment[] = [];
  private vaccinations: Vaccination[] = [];
  private protocols: VaccineProtocol[] = [];
  private outbreakList: Outbreak[] = [];
  private ownerList: Owner[] = [];
  private billList: Billing[] = [];
  private billItemList: BillItem[] = [];
  private billPaymentList: BillPayment[] = [];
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

    // --- Owners (clients) ---
    // Reserved fictional 555-01xx numbers are demo-only and must not be contacted.
    const aslam: Owner = { id: this.id(), name: "Demo Owner A", phone: "+1 202 555 0100", area: "Demo locality A", createdAt: base };
    const fatima: Owner = { id: this.id(), name: "Demo Owner B", phone: "+1 202 555 0101", area: "Demo locality A", createdAt: base };
    const ali: Owner = { id: this.id(), name: "Demo Owner C", phone: "+1 202 555 0102", area: "Demo locality B", createdAt: base };
    const sana: Owner = { id: this.id(), name: "Demo Owner D", phone: "+1 202 555 0103", area: "Demo locality B", createdAt: base };
    const hassan: Owner = { id: this.id(), name: "Demo Owner E", phone: "+1 202 555 0104", area: "Demo locality C", createdAt: base };
    this.ownerList.push(aslam, fatima, ali, sana, hassan);

    // --- Animals (linked to owners; ids captured for the rows below) ---
    const bholi: Animal = { id: this.id(), ownerId: aslam.id, name: "Demo Animal A", species: "cow", breed: "Sahiwal", age: 5, weight: "450.00", weightUnit: "kg", priorHistory: null, lastVaccineDate: null, ownerName: aslam.name, ownerContact: aslam.phone, location: "Demo locality A" };
    const rani: Animal = { id: this.id(), ownerId: fatima.id, name: "Demo Animal B", species: "buffalo", breed: "Nili-Ravi", age: 4, weight: "380.00", weightUnit: "kg", priorHistory: null, lastVaccineDate: null, ownerName: fatima.name, ownerContact: fatima.phone, location: "Demo locality A" };
    const simba: Animal = { id: this.id(), ownerId: ali.id, name: "Demo Animal C", species: "dog", breed: "German Shepherd", age: 3, weight: "30.50", weightUnit: "kg", priorHistory: null, lastVaccineDate: null, ownerName: ali.name, ownerContact: ali.phone, location: "Demo locality B" };
    const mano: Animal = { id: this.id(), ownerId: sana.id, name: "Demo Animal D", species: "cat", breed: "Persian", age: 2, weight: "4.00", weightUnit: "kg", priorHistory: null, lastVaccineDate: null, ownerName: sana.name, ownerContact: sana.phone, location: "Demo locality B" };
    const bakra: Animal = { id: this.id(), ownerId: hassan.id, name: "Demo Animal E", species: "goat", breed: "Beetal", age: 1, weight: "35.00", weightUnit: "kg", priorHistory: null, lastVaccineDate: null, ownerName: hassan.name, ownerContact: hassan.phone, location: "Demo locality C" };
    this.animals.push(bholi, rani, simba, mano, bakra);

    // --- Visits ---
    const fmdVisit: VisitRecord = { id: this.id(), animalId: bholi.id, visitDate: daysFromNow(-10), symptoms: "Reduced appetite, salivation", diagnosis: "Foot and Mouth Disease (suspected)", treatment: "Supportive care, antiseptic mouth wash", medications: "Meloxicam, B-complex", veterinarianName: "Demo Veterinarian A", notes: "Isolate animal; recheck in 7 days" };
    const pawVisit: VisitRecord = { id: this.id(), animalId: simba.id, visitDate: daysFromNow(-5), symptoms: "Limping on front-left paw", diagnosis: "Minor paw injury", treatment: "Wound cleaning, bandage", medications: "Antibiotic spray", veterinarianName: "Demo Veterinarian B", notes: "Owner advised to limit activity" };
    const tickVisit: VisitRecord = { id: this.id(), animalId: rani.id, visitDate: daysFromNow(-2), symptoms: "Fever, drop in milk yield", diagnosis: "Tick fever (suspected)", treatment: "Antipyretic, fluid therapy", medications: "Oxytetracycline (antibiotic)", veterinarianName: "Demo Veterinarian A", notes: "Monitor temperature daily" };
    this.visits.push(fmdVisit, pawVisit, tickVisit);

    // --- Vaccinations ---
    const fmdVax: Vaccination = { id: this.id(), animalId: bholi.id, vaccineName: "FMD Vaccine", dateAdministered: daysFromNow(-170), nextDueDate: daysFromNow(-3), administeredBy: "Demo Veterinarian A" };
    const hsVax: Vaccination = { id: this.id(), animalId: rani.id, vaccineName: "HS Vaccine", dateAdministered: daysFromNow(-90), nextDueDate: daysFromNow(5), administeredBy: "Demo Veterinarian B" };
    const rabiesVax: Vaccination = { id: this.id(), animalId: simba.id, vaccineName: "Rabies Vaccine", dateAdministered: daysFromNow(-30), nextDueDate: daysFromNow(335), administeredBy: "Demo Veterinarian B" };
    this.vaccinations.push(fmdVax, hsVax, rabiesVax);

    // --- Inventory ---
    const stockedAt = new Date(base.getTime() - 30 * 24 * 60 * 60 * 1000); // 30 days ago
    this.inventory.push(
      { id: this.id(), itemName: "Oxytetracycline Injection", category: "Medicine", currentStock: 45, unit: "vials", minStockLevel: 10, lastUpdated: stockedAt, cost: "350.00", quantity: 45, lowStockThreshold: 10, initialStock: 60 },
      { id: this.id(), itemName: "FMD Vaccine", category: "Vaccine", currentStock: 8, unit: "doses", minStockLevel: 15, lastUpdated: stockedAt, cost: "520.00", quantity: 8, lowStockThreshold: 15, initialStock: 50 },
      { id: this.id(), itemName: "Syringes 10ml", category: "Equipment", currentStock: 200, unit: "pcs", minStockLevel: 50, lastUpdated: stockedAt, cost: "25.00", quantity: 200, lowStockThreshold: 50, initialStock: 500 },
      { id: this.id(), itemName: "Ivermectin Pour-On", category: "Medicine", currentStock: 32, unit: "bottles", minStockLevel: 12, lastUpdated: stockedAt, cost: "890.00", quantity: 32, lowStockThreshold: 12, initialStock: 40 },
    );

    // --- Appointments (one CLINIC, one HOME_VISIT to showcase both modes) ---
    const todayAt = (h: number) => {
      const d = new Date();
      d.setHours(h, 0, 0, 0);
      return d;
    };
    const aptToday: Appointment = { id: this.id(), animalId: rani.id, ownerName: fatima.name, appointmentDate: todayAt(11), reason: "Follow-up: tick fever", status: "scheduled", visitMode: "CLINIC", durationMinutes: 30 };
    const aptHome: Appointment = { id: this.id(), animalId: bakra.id, ownerName: hassan.name, appointmentDate: daysFromNow(1), reason: "Deworming", status: "scheduled", visitMode: "HOME_VISIT", durationMinutes: 60 };
    const aptDone: Appointment = { id: this.id(), animalId: simba.id, ownerName: ali.name, appointmentDate: daysFromNow(-1), reason: "Bandage change", status: "completed", visitMode: "CLINIC", durationMinutes: 30 };
    this.appointments.push(aptToday, aptHome, aptDone);

    // --- Outbreaks ---
    this.outbreakList.push(
      { id: this.id(), diseaseName: "Foot and Mouth Disease", location: "Demo locality A", province: "Demo region", geoCoordinates: "", advisory: "Restrict animal movement; vaccinate healthy stock", status: "active", reportedDate: daysFromNow(-6), affectedCount: 24 },
      { id: this.id(), diseaseName: "Lumpy Skin Disease", location: "Demo locality B", province: "Demo region", geoCoordinates: "", advisory: "Vector control and isolation advised", status: "contained", reportedDate: daysFromNow(-20), affectedCount: 11 },
    );

    // --- Notifications ---
    this.notificationList.push(
      { id: this.id(), type: "vaccine", title: "Vaccination Due", message: `Bholi (cow #${bholi.id}) needs FMD Vaccine booster`, targetDate: daysFromNow(-3), isRead: false },
      { id: this.id(), type: "stock", title: "Low Stock Alert", message: "FMD Vaccine is running low (8 doses remaining).", targetDate: new Date(), isRead: false },
    );

    // --- Bills (one paid, one unpaid so the dashboard alert is visible) ---
    const paidBill: Billing = {
      id: this.id(), visitId: pawVisit.id, ownerId: ali.id, ownerName: ali.name, description: "Paw injury treatment",
      totalAmount: "1500.00", amountPaid: "1500.00", paymentMethod: "cash", rxInstructions: "Apply spray twice daily for 5 days.",
      status: "paid", stockDeducted: false, voidedAt: null, createdAt: daysFromNow(-1),
    };
    const unpaidBill: Billing = {
      id: this.id(), visitId: tickVisit.id, ownerId: fatima.id, ownerName: fatima.name, description: "Tick fever follow-up",
      totalAmount: "2350.00", amountPaid: "0.00", paymentMethod: null, rxInstructions: null,
      status: "unpaid", stockDeducted: false, voidedAt: null, createdAt: daysFromNow(0),
    };
    this.billList.push(paidBill, unpaidBill);
    this.billItemList.push(
      { id: this.id(), billId: paidBill.id, description: "Wound cleaning and bandage", quantity: 1, unitPrice: "800.00", inventoryItemId: null, unitFactor: "1.0000" },
      { id: this.id(), billId: paidBill.id, description: "Antibiotic spray", quantity: 1, unitPrice: "450.00", inventoryItemId: null, unitFactor: "1.0000" },
      { id: this.id(), billId: paidBill.id, description: "Consultation", quantity: 1, unitPrice: "250.00", inventoryItemId: null, unitFactor: "1.0000" },
      { id: this.id(), billId: unpaidBill.id, description: "Oxytetracycline injection", quantity: 2, unitPrice: "350.00", inventoryItemId: null, unitFactor: "1.0000" },
      { id: this.id(), billId: unpaidBill.id, description: "IV fluids", quantity: 1, unitPrice: "1200.00", inventoryItemId: null, unitFactor: "1.0000" },
      { id: this.id(), billId: unpaidBill.id, description: "Consultation", quantity: 1, unitPrice: "250.00", inventoryItemId: null, unitFactor: "1.0000" },
    );
    this.billPaymentList.push(
      { id: this.id(), billId: paidBill.id, amount: "1500.00", method: "cash", paidAt: daysFromNow(-1), voidedAt: null },
    );

    // --- Owner messages (WhatsApp outbox drafts; dedupe keys match seed rows) ---
    this.ownerMessageList.push(
      { id: this.id(), animalId: rani.id, billId: null, ownerName: fatima.name, phone: fatima.phone!, type: "appointment", message: "یاد دہانی: آپ کی اپائنٹمنٹ آج 11:00 بجے مقرر ہے۔ براہِ کرم وقت پر پہنچیں۔ — VetFlow", status: "draft", languageMode: "URDU_SCRIPT", dedupeKey: `owner-apt-${aptToday.id}`, createdAt: base, sentAt: null },
      { id: this.id(), animalId: bholi.id, billId: null, ownerName: aslam.name, phone: aslam.phone!, type: "vaccination", message: "آپ کے جانور کی FMD ویکسین کا وقت ہو گیا ہے۔ براہِ کرم اپائنٹمنٹ کروائیں۔ — VetFlow", status: "draft", languageMode: "URDU_SCRIPT", dedupeKey: `owner-vax-${fmdVax.id}`, createdAt: base, sentAt: null },
      { id: this.id(), animalId: null, billId: unpaidBill.id, ownerName: fatima.name, phone: fatima.phone!, type: "payment", message: `آپ کے بل ${formatBillNumber(unpaidBill.id)} کی ادائیگی باقی ہے: PKR 2,350۔ براہِ کرم جلد ادائیگی مکمل کریں۔ شکریہ۔ — VetFlow`, status: "draft", languageMode: "URDU_SCRIPT", dedupeKey: `payment-nudge-${unpaidBill.id}`, createdAt: base, sentAt: null },
    );
  }

  // --- Owners ---
  async getOwners(): Promise<Owner[]> {
    return [...this.ownerList].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getOwner(id: number): Promise<Owner | undefined> {
    return this.ownerList.find((o) => o.id === id);
  }

  async createOwner(insert: NewOwner): Promise<Owner> {
    const owner: Owner = {
      area: insert.area ?? null,
      phone: insert.phone ?? null,
      createdAt: insert.createdAt ?? new Date(),
      ...insert,
      id: this.id(),
    };
    this.ownerList.push(owner);
    return owner;
  }

  async findOwnerByName(name: string): Promise<Owner | undefined> {
    const needle = name.trim().toLowerCase();
    return this.ownerList.find((o) => o.name.trim().toLowerCase() === needle);
  }

  async findOrCreateOwner(name: string, phone?: string | null, area?: string | null): Promise<Owner> {
    const wanted = normalizePkPhone(phone);
    if (wanted) {
      const byPhone = this.ownerList.find((o) => normalizePkPhone(o.phone) === wanted);
      if (byPhone) return byPhone;
    }
    const needle = name.trim().toLowerCase();
    const byName = this.ownerList.find((o) => o.name.trim().toLowerCase() === needle);
    if (byName) return byName;
    return this.createOwner({ name: name.trim(), phone: phone ?? null, area: area ?? null });
  }

  async resolveOwnerContact(ownerId?: number | null, ownerName?: string | null, visitId?: number | null): Promise<string | null> {
    if (ownerId) {
      const owner = this.ownerList.find((o) => o.id === ownerId);
      if (owner?.phone) return owner.phone;
    }
    if (visitId) {
      const visit = this.visits.find((v) => v.id === visitId);
      if (visit) {
        const animal = this.animals.find((a) => a.id === visit.animalId);
        if (animal?.ownerContact) return animal.ownerContact;
      }
    }
    if (ownerName) {
      const needle = ownerName.trim().toLowerCase();
      const owner = this.ownerList.find((o) => o.name.trim().toLowerCase() === needle);
      if (owner?.phone) return owner.phone;
      const animal = this.animals.find((a) => (a.ownerName ?? "").trim().toLowerCase() === needle);
      if (animal?.ownerContact) return animal.ownerContact;
    }
    return null;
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
      ownerId: insert.ownerId ?? null,
      breed: insert.breed ?? null,
      age: insert.age ?? null,
      weight: insert.weight ?? null,
      weightUnit: insert.weightUnit ?? "kg",
      priorHistory: insert.priorHistory ?? null,
      lastVaccineDate: insert.lastVaccineDate ?? null,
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
      visitMode: "CLINIC",
      durationMinutes: 30,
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

  async getVisitRecord(id: number): Promise<VisitRecord | undefined> {
    return this.visits.find((v) => v.id === id);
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

  // --- Visit attachments ---
  async createVisitAttachment(visitId: number, attachment: Omit<NewVisitAttachment, "visitId">): Promise<VisitAttachment> {
    const row: VisitAttachment = {
      ...attachment,
      visitId,
      createdAt: new Date(),
      id: this.id(),
    };
    this.attachments.push(row);
    return row;
  }

  async getVisitAttachments(visitId: number): Promise<VisitAttachment[]> {
    return this.attachments.filter((a) => a.visitId === visitId).sort((a, b) => a.id - b.id);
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

  // --- Vaccine protocols ---
  async getVaccineProtocols(): Promise<VaccineProtocol[]> {
    return [...this.protocols].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getVaccineProtocol(id: number): Promise<VaccineProtocol | undefined> {
    return this.protocols.find((p) => p.id === id);
  }

  async createVaccineProtocol(insert: NewVaccineProtocol): Promise<VaccineProtocol> {
    const protocol: VaccineProtocol = {
      species: insert.species ?? null,
      doseIntervalDays: insert.doseIntervalDays ?? 0,
      totalDoses: insert.totalDoses ?? 1,
      boosterIntervalDays: insert.boosterIntervalDays ?? 365,
      notes: insert.notes ?? null,
      ...insert,
      id: this.id(),
    };
    this.protocols.push(protocol);
    return protocol;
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

  // --- Billings (ledger) ---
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
      amountPaid: "0.00",
      paymentMethod: null,
      rxInstructions: insert.rxInstructions ?? null,
      voidedAt: null,
      ownerId: insert.ownerId ?? null,
      ...insert,
      totalAmount: total.toFixed(2),
      stockDeducted: false,
      id: this.id(),
    } as Billing;
    this.billList.push(bill);
    const savedItems: BillItem[] = items.map((item) => ({
      id: this.id(),
      billId: bill.id,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice.toFixed(2),
      inventoryItemId: item.inventoryItemId ?? null,
      unitFactor: (item.unitFactor ?? 1).toFixed(4),
    }));
    this.billItemList.push(...savedItems);

    // --- stock auto-deduction (mirrors the DB transaction; clamps at zero) ---
    let deductedAny = false;
    for (const item of items) {
      if (!item.inventoryItemId) continue;
      const existing = this.inventory.find((i) => i.id === item.inventoryItemId);
      if (!existing) {
        console.warn(`⚠️  Billing: inventory item #${item.inventoryItemId} not found — no stock deducted.`);
        continue;
      }
      const units = item.quantity * (item.unitFactor ?? 1);
      const wasAbove = existing.quantity > existing.lowStockThreshold;
      existing.quantity = Math.max(0, existing.quantity - units);
      existing.currentStock = Math.max(0, existing.currentStock - units);
      existing.lastUpdated = new Date();
      deductedAny = true;

      if (wasAbove && existing.quantity <= existing.lowStockThreshold) {
        await this.createNotification({
          type: "stock",
          title: "Low Stock Alert",
          message: `${existing.itemName} is running low (${existing.quantity} ${existing.unit} remaining).`,
          targetDate: new Date(),
        });
      }
    }
    bill.stockDeducted = deductedAny;

    return this.withItems(bill);
  }

  async updateBillingStatus(id: number, status: string, method?: string): Promise<BillWithItems | undefined> {
    if (status === "paid") {
      const bill = this.billList.find((b) => b.id === id);
      if (!bill) return undefined;
      const remaining = balanceDue(bill.totalAmount, bill.amountPaid);
      if (remaining > 0.005) {
        return this.addBillPayment(id, remaining, method || "cash");
      }
      return this.withItems(bill);
    }

    const bill = this.billList.find((b) => b.id === id);
    if (!bill) return undefined;

    if (status === "void") {
      bill.voidedAt = new Date();
    } else {
      // 'unpaid': void the payment rows (reversible, never destroyed) + unvoid
      bill.voidedAt = null;
      bill.amountPaid = "0.00";
      bill.paymentMethod = null;
      for (const p of this.billPaymentList) {
        if (p.billId === id && !p.voidedAt) p.voidedAt = new Date();
      }
    }
    return this.withItems(bill);
  }

  async addBillPayment(id: number, amount: number, method: string): Promise<BillWithItems | undefined> {
    const bill = this.billList.find((b) => b.id === id);
    if (!bill) return undefined;

    const paid = parseFloat(bill.amountPaid);
    const total = parseFloat(bill.totalAmount);
    this.billPaymentList.push({
      id: this.id(),
      billId: id,
      amount: amount.toFixed(2),
      method,
      paidAt: new Date(),
      voidedAt: null,
    });
    bill.amountPaid = Math.min(total, paid + amount).toFixed(2);
    bill.paymentMethod = method;
    bill.voidedAt = null;
    return this.withItems(bill);
  }

  private withItems(bill: Billing): BillWithItems {
    const synced = syncBillStatus(bill);
    return {
      ...synced,
      items: this.billItemList.filter((i) => i.billId === bill.id).sort((a, b) => a.id - b.id),
      payments: this.billPaymentList.filter((p) => p.billId === bill.id).sort((a, b) => a.id - b.id),
      balanceDue: money(balanceDue(bill.totalAmount, bill.amountPaid)),
      billNumber: formatBillNumber(bill.id),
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
      billId: null,
      ownerName: null,
      status: "draft",
      languageMode: "URDU_SCRIPT",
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
  if (process.env.NODE_ENV === "production" && !hasDatabase) {
    throw new Error("A valid PostgreSQL DATABASE_URL is required in production.");
  }
  if (hasDatabase && pool) {
    const reachable = await pingDatabase();
    if (reachable) {
      await ensureSchema(pool);
      storage = new DatabaseStorage();
      storageMode = "postgres";
      console.log("🗄️  Storage: PostgreSQL (persistent)");
      await seedDefaultProtocols(storage);
      return storage;
    }
    if (process.env.NODE_ENV === "production") {
      throw new Error("PostgreSQL is unreachable in production; refusing to start with volatile in-memory storage.");
    }
    console.warn("⚠️  DATABASE_URL is set but the database is unreachable — using in-memory storage.");
  }

  storage = new MemStorage();
  storageMode = "in-memory";
  console.log("🗄️  Storage: in-memory (set a reachable DATABASE_URL for persistence)");
  await seedDefaultProtocols(storage);
  return storage;
}

/** Inserts the starter vaccination protocols when the table is empty. */
async function seedDefaultProtocols(instance: IStorage) {
  try {
    const existing = await instance.getVaccineProtocols();
    if (existing.length === 0) {
      for (const protocol of DEFAULT_VACCINE_PROTOCOLS) {
        await instance.createVaccineProtocol(protocol);
      }
      console.log(`💉 Seeded ${DEFAULT_VACCINE_PROTOCOLS.length} default vaccine protocols.`);
    }
  } catch (err) {
    console.warn("⚠️  Could not seed vaccine protocols:", (err as Error).message);
  }
}

/**
 * Schema lifecycle: a fresh database gets the complete DDL; an existing
 * database gets the idempotent migration (adds new tables/columns without
 * touching data).
 */
async function ensureSchema(pool: NonNullable<typeof import("./db").pool>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'animals'",
    );
    if (result.rowCount === 0) {
      const { SCHEMA_SQL } = await import("./schema-sql");
      console.log("🛠️  Empty database detected — creating schema…");
      await client.query(SCHEMA_SQL);
      console.log("✅ Schema created.");
    }
    const { MIGRATION_SQL } = await import("./schema-sql");
    await client.query(MIGRATION_SQL);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new Error(`Database schema initialization failed: ${(err as Error).message}`);
  } finally {
    client.release();
  }
}
