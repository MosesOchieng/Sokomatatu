import {
  index,
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const whatsappConversations = pgTable("whatsapp_conversations", {
  phone: varchar("phone", { length: 40 }).primaryKey(),
  stage: varchar("stage", { length: 24 }).notNull().default("menu"),
  market: varchar("market", { length: 120 }).notNull().default(""),
  destination: varchar("destination", { length: 120 }).notNull().default(""),
  goods: varchar("goods", { length: 180 }).notNull().default(""),
  quantity: varchar("quantity", { length: 180 }).notNull().default(""),
  optedOut: boolean("opted_out").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const whatsappBookings = pgTable(
  "whatsapp_bookings",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    bookingRef: varchar("booking_ref", { length: 16 }).notNull().unique(),
    phone: varchar("phone", { length: 40 }).notNull(),
    market: varchar("market", { length: 120 }).notNull(),
    destination: varchar("destination", { length: 120 }).notNull(),
    goods: varchar("goods", { length: 180 }).notNull(),
    quantity: varchar("quantity", { length: 180 }).notNull(),
    status: varchar("status", { length: 24 })
      .$type<BookingStatus>()
      .notNull()
      .default("awaiting_dispatch"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("whatsapp_bookings_route_status_idx").on(
      table.market,
      table.destination,
      table.status,
    ),
    index("whatsapp_bookings_phone_created_idx").on(
      table.phone,
      table.createdAt,
    ),
  ],
);

export const whatsappInboundEvents = pgTable("whatsapp_inbound_events", {
  messageSid: varchar("message_sid", { length: 64 }).primaryKey(),
  reply: text("reply").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type BookingStatus =
  | "awaiting_dispatch"
  | "confirmed"
  | "pickup"
  | "in_transit"
  | "delivered"
  | "cancelled";
