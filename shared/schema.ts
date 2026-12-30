import { pgTable, text, serial, integer, timestamp, boolean, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Animals Table
export const animals = pgTable("animals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  species: text("species").notNull(),
  breed: text("breed"),
  age: integer("age"),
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
});

// Billings Table
export const billings = pgTable("billings", {
  id: serial("id").primaryKey(),
  visitId: integer("visit_id").references(() => visitRecords.id, { onDelete: "cascade" }),
  ownerName: text("owner_name"),
  description: text("description"),
  totalAmount: numeric("total_amount", { precision: 10, scale: 2 }).notNull(),
  status: text("status").notNull().default("unpaid"),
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
  ownerName: text("owner_name"),
  phone: text("phone").notNull(),
  type: text("type").notNull(), // 'vaccination', 'appointment', 'custom'
  message: text("message").notNull(),
  status: text("status").notNull().default("draft"), // 'draft' | 'sent'
  dedupeKey: text("dedupe_key"),
  createdAt: timestamp("created_at").defaultNow(),
  sentAt: timestamp("sent_at"),
});

// Insert Schemas
export const insertAnimalSchema = createInsertSchema(animals).omit({ id: true });
export const insertVisitSchema = createInsertSchema(visitRecords).omit({ id: true });
export const insertInventorySchema = createInsertSchema(inventory).omit({ id: true });
export const insertVaccinationSchema = createInsertSchema(vaccinations).omit({ id: true });
export const insertOutbreakSchema = createInsertSchema(outbreaks).omit({ id: true });
export const insertAppointmentSchema = createInsertSchema(appointments).omit({ id: true });
export const insertBillingsSchema = createInsertSchema(billings).omit({ id: true });
export const insertBillItemSchema = createInsertSchema(billItems).omit({ id: true, billId: true });
export const insertNotificationsSchema = createInsertSchema(notifications).omit({ id: true });
export const insertOwnerMessageSchema = createInsertSchema(ownerMessages).omit({ id: true });

// Types
export type Animal = typeof animals.$inferSelect;
export type VisitRecord = typeof visitRecords.$inferSelect;
export type InventoryItem = typeof inventory.$inferSelect;
export type Vaccination = typeof vaccinations.$inferSelect;
export type Outbreak = typeof outbreaks.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type Billing = typeof billings.$inferSelect;
export type BillItem = typeof billItems.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type OwnerMessage = typeof ownerMessages.$inferSelect;
