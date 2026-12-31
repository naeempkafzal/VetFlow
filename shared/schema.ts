import { pgTable, text, serial, integer, timestamp, boolean, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const appUsers = pgTable("app_users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

export const authLoginLimits = pgTable("auth_login_limits", {
  throttleKey: text("throttle_key").primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  attempts: integer("attempts").notNull().default(0),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }).notNull().defaultNow(),
});

// Owners Table (clients) — one owner has many animals
export const owners = pgTable("owners", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"),
  area: text("area"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Animals Table (ownerName/ownerContact are denormalized snapshots of the linked owner)
export const animals = pgTable("animals", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id").references(() => owners.id),
  name: text("name").notNull(),
  species: text("species").notNull(),
  breed: text("breed"),
  age: integer("age"),
  weight: numeric("weight", { precision: 6, scale: 2 }),
  weightUnit: text("weight_unit").default("kg"),
  priorHistory: text("prior_history"),
  lastVaccineDate: timestamp("last_vaccine_date"),
  ownerName: text("owner_name").notNull(),
  ownerContact: text("owner_contact"),
  location: text("location"),
});

// Medical Visits Table
export const visitRecords = pgTable("visit_records", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull(),
  visitDate: timestamp("visit_date").defaultNow().notNull(),
  symptoms: text("symptoms"),
  diagnosis: text("diagnosis").notNull(),
  treatment: text("treatment").notNull(),
  medications: text("medications"),
  veterinarianName: text("veterinarian_name"),
  notes: text("notes"),
});

// Visit attachments (lab reports, X-rays, photos) stored as data URLs
export const visitAttachments = pgTable("visit_attachments", {
  id: serial("id").primaryKey(),
  visitId: integer("visit_id")
    .notNull()
    .references(() => visitRecords.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  data: text("data").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Inventory Table (with Stock Logic Fields)
export const inventory = pgTable("inventory", {
  id: serial("id").primaryKey(),
  itemName: text("item_name").notNull(),
  category: text("category"),
  currentStock: integer("current_stock").notNull().default(0),
  unit: text("unit").notNull().default("pcs"),
  minStockLevel: integer("min_stock_level").notNull().default(5),
  lastUpdated: timestamp("last_updated").defaultNow(),
  cost: numeric("cost", { precision: 10, scale: 2 }).notNull(),
  quantity: integer("quantity").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(10),
  initialStock: integer("initial_stock").default(0), // For consumption forecasting
});

// Reusable vaccination protocol templates (dose intervals + booster cadence)
export const vaccineProtocols = pgTable("vaccine_protocols", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  species: text("species"),
  doseIntervalDays: integer("dose_interval_days").notNull().default(0), // gap between series doses
  totalDoses: integer("total_doses").notNull().default(1), // doses in the primary series
  boosterIntervalDays: integer("booster_interval_days").notNull().default(365),
  notes: text("notes"),
});

// Vaccinations Table
export const vaccinations = pgTable("vaccinations", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull(),
  vaccineName: text("vaccine_name").notNull(),
  dateAdministered: timestamp("date_administered").defaultNow().notNull(),
  nextDueDate: timestamp("next_due_date"),
  administeredBy: text("administered_by"),
});

// Outbreaks Table
export const outbreaks = pgTable("outbreaks", {
  id: serial("id").primaryKey(),
  diseaseName: text("disease_name").notNull(),
  location: text("location").notNull(),
  province: text("province"),
  geoCoordinates: text("geo_coordinates"),
  advisory: text("advisory"),
  status: text("status").notNull(),
  reportedDate: timestamp("reported_date").defaultNow().notNull(),
  affectedCount: integer("affected_count").default(0),
});

// Appointments Table
export const appointments = pgTable("appointments", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id"),
  ownerName: text("owner_name").notNull(),
  appointmentDate: timestamp("appointment_date").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("scheduled"),
  visitMode: text("visit_mode").notNull().default("CLINIC"), // 'CLINIC' | 'HOME_VISIT'
  durationMinutes: integer("duration_minutes").notNull().default(30),
});

// Billings Table (ledger: totalAmount, amountPaid -> computed PAID/PARTIAL/UNPAID)
export const billings = pgTable("billings", {
  id: serial("id").primaryKey(),
  visitId: integer("visit_id").references(() => visitRecords.id, { onDelete: "cascade" }),
  ownerId: integer("owner_id"),
  ownerName: text("owner_name"),
  description: text("description"),
  totalAmount: numeric("total_amount", { precision: 10, scale: 2 }).notNull(),
  amountPaid: numeric("amount_paid", { precision: 10, scale: 2 }).notNull().default("0"),
  paymentMethod: text("payment_method"),
  rxInstructions: text("rx_instructions"),
  status: text("status").notNull().default("unpaid"), // computed: paid|partial|unpaid|voided
  stockDeducted: boolean("stock_deducted").notNull().default(false), // auto-deduct idempotency guard
  voidedAt: timestamp("voided_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Bill line items (medicines, consultation, procedures)
export const billItems = pgTable("bill_items", {
  id: serial("id").primaryKey(),
  billId: integer("bill_id")
    .notNull()
    .references(() => billings.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
  inventoryItemId: integer("inventory_item_id"), // optional stock link for auto-deduction
  unitFactor: numeric("unit_factor", { precision: 10, scale: 4 }).notNull().default("1"), // dispense units -> stock units
});

// Payment ledger (auditable — rows are voided, never deleted)
export const billPayments = pgTable("bill_payments", {
  id: serial("id").primaryKey(),
  billId: integer("bill_id")
    .notNull()
    .references(() => billings.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  method: text("method").notNull().default("cash"), // cash | jazzcash | easypaisa | raast | card | bank | other
  paidAt: timestamp("paid_at").defaultNow(),
  voidedAt: timestamp("voided_at"),
});

// Notifications Table
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(), // 'vaccine', 'appointment', 'stock'
  title: text("title").notNull(),
  message: text("message"),
  targetDate: timestamp("target_date").notNull(),
  isRead: boolean("is_read").default(false),
});

// Owner-facing WhatsApp messages (outbox)
export const ownerMessages = pgTable("owner_messages", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id"),
  billId: integer("bill_id"),
  ownerName: text("owner_name"),
  phone: text("phone").notNull(),
  type: text("type").notNull(), // 'vaccination', 'appointment', 'payment', 'custom'
  message: text("message").notNull(),
  status: text("status").notNull().default("draft"), // 'draft' | 'sent'
  languageMode: text("language_mode").notNull().default("URDU_SCRIPT"), // URDU_SCRIPT | ROMAN_URDU | ENGLISH
  dedupeKey: text("dedupe_key"),
  createdAt: timestamp("created_at").defaultNow(),
  sentAt: timestamp("sent_at"),
});

// Insert Schemas
// drizzle-zod's generated Zod 4 object types currently infer the omit key as
// `never` for Drizzle table columns. The runtime schema still has these keys;
// cast only the omit mask so validation and generated schema shape are intact.
const omitGeneratedColumns = (schema: ReturnType<typeof createInsertSchema>, keys: Record<string, true>) =>
  (schema as any).omit(keys);

export const insertOwnerSchema = omitGeneratedColumns(createInsertSchema(owners), { id: true });
export const insertAnimalSchema = omitGeneratedColumns(createInsertSchema(animals), { id: true });
export const insertVisitSchema = omitGeneratedColumns(createInsertSchema(visitRecords), { id: true });
export const insertVisitAttachmentSchema = omitGeneratedColumns(createInsertSchema(visitAttachments), { id: true });
export const insertInventorySchema = omitGeneratedColumns(createInsertSchema(inventory), { id: true });
export const insertVaccinationSchema = omitGeneratedColumns(createInsertSchema(vaccinations), { id: true });
export const insertVaccineProtocolSchema = omitGeneratedColumns(createInsertSchema(vaccineProtocols), { id: true });
export const insertOutbreakSchema = omitGeneratedColumns(createInsertSchema(outbreaks), { id: true });
export const insertAppointmentSchema = omitGeneratedColumns(createInsertSchema(appointments), { id: true });
export const insertBillingsSchema = omitGeneratedColumns(createInsertSchema(billings), { id: true });
export const insertBillItemSchema = omitGeneratedColumns(createInsertSchema(billItems), { id: true, billId: true });
export const insertBillPaymentSchema = omitGeneratedColumns(createInsertSchema(billPayments), { id: true, billId: true });
export const insertNotificationsSchema = omitGeneratedColumns(createInsertSchema(notifications), { id: true });
export const insertOwnerMessageSchema = omitGeneratedColumns(createInsertSchema(ownerMessages), { id: true });

// Types
export type Owner = typeof owners.$inferSelect;
export type Animal = typeof animals.$inferSelect;
export type VisitRecord = typeof visitRecords.$inferSelect;
export type VisitAttachment = typeof visitAttachments.$inferSelect;
export type InventoryItem = typeof inventory.$inferSelect;
export type VaccineProtocol = typeof vaccineProtocols.$inferSelect;
export type Vaccination = typeof vaccinations.$inferSelect;
export type Outbreak = typeof outbreaks.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type Billing = typeof billings.$inferSelect;
export type BillItem = typeof billItems.$inferSelect;
export type BillPayment = typeof billPayments.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type OwnerMessage = typeof ownerMessages.$inferSelect;
