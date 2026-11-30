import { randomUUID, timingSafeEqual } from "node:crypto";
import {
  and,
  count,
  desc,
  eq,
  ne,
} from "drizzle-orm";
import {
  db,
  whatsappBookings,
  whatsappConversations,
  whatsappInboundEvents,
  type BookingStatus,
} from "@workspace/db";
import {
  initialConversation,
  transitionConversation,
  type ConversationStage,
  type ConversationState,
} from "./conversation";

const conversationStages = new Set<ConversationStage>([
  "menu",
  "market",
  "destination",
  "goods",
  "quantity",
  "confirm",
  "track_ref",
]);

const statusLabels: Record<BookingStatus, string> = {
  awaiting_dispatch: "Received — a local dispatcher will review your route.",
  confirmed: "A dispatcher confirmed your request. Follow their pickup instructions.",
  pickup: "Pickup is ready. Meet at the agreed market dispatch point.",
  in_transit: "Your shared cargo is marked in transit.",
  delivered: "Your cargo is marked delivered. Thank you for riding together.",
  cancelled: "This booking has been cancelled. Reply BOOK to make a new request.",
};

function toConversationState(row: typeof whatsappConversations.$inferSelect): ConversationState {
  return {
    phone: row.phone,
    stage: conversationStages.has(row.stage as ConversationStage)
      ? (row.stage as ConversationStage)
      : "menu",
    market: row.market,
    destination: row.destination,
    goods: row.goods,
    quantity: row.quantity,
    optedOut: row.optedOut,
  };
}

export async function handleWhatsAppMessage(input: {
  messageSid: string;
  phone: string;
  body: string;
}): Promise<{ reply: string; duplicate: boolean }> {
  return db.transaction(async (tx) => {
    const [claimedEvent] = await tx
      .insert(whatsappInboundEvents)
      .values({ messageSid: input.messageSid })
      .onConflictDoNothing()
      .returning({ messageSid: whatsappInboundEvents.messageSid });

    if (!claimedEvent) {
      const [existingEvent] = await tx
        .select({ reply: whatsappInboundEvents.reply })
        .from(whatsappInboundEvents)
        .where(eq(whatsappInboundEvents.messageSid, input.messageSid))
        .limit(1);
      return { reply: existingEvent?.reply ?? "", duplicate: true };
    }

    const [savedConversation] = await tx
      .select()
      .from(whatsappConversations)
      .where(eq(whatsappConversations.phone, input.phone))
      .limit(1);
    const current = savedConversation
      ? toConversationState(savedConversation)
      : initialConversation(input.phone);
    const transition = transitionConversation(current, input.body);
    let response: string;

    if (transition.intent.type === "create_booking") {
      const [matchingRequests] = await tx
        .select({ total: count() })
        .from(whatsappBookings)
        .where(
          and(
            eq(whatsappBookings.market, current.market),
            eq(whatsappBookings.destination, current.destination),
            eq(whatsappBookings.status, "awaiting_dispatch"),
            ne(whatsappBookings.phone, input.phone),
          ),
        );

      const bookingRef = `SM-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
      await tx.insert(whatsappBookings).values({
        bookingRef,
        phone: input.phone,
        market: current.market,
        destination: current.destination,
        goods: current.goods,
        quantity: current.quantity,
      });
      const matchingCount = Number(matchingRequests?.total ?? 0);
      const matchNote =
        matchingCount > 0
          ? `There ${matchingCount === 1 ? "is" : "are"} ${matchingCount} other open request${matchingCount === 1 ? "" : "s"} for this route. A dispatcher will review whether the loads can be grouped.`
          : "A dispatcher will check for other traders heading the same way.";
      response = `Request received: ${bookingRef}.\nFrom: ${current.market}\nTo: ${current.destination}\n${matchNote}\n\nA dispatcher must confirm your vehicle and actual fare before you travel. No payment has been collected. Reply TRACK to check progress.`;
    } else if (transition.intent.type === "track_booking") {
      const [booking] = await tx
        .select({
          bookingRef: whatsappBookings.bookingRef,
          status: whatsappBookings.status,
        })
        .from(whatsappBookings)
        .where(
          and(
            eq(whatsappBookings.bookingRef, transition.intent.bookingRef),
            eq(whatsappBookings.phone, input.phone),
          ),
        )
        .limit(1);
      response = booking
        ? `${booking.bookingRef}: ${statusLabels[booking.status]}`
        : "I could not find that booking for this WhatsApp number. Check the reference, or reply BOOK to make a request.";
    } else {
      response = transition.intent.text;
    }

    await tx
      .insert(whatsappConversations)
      .values({
        ...transition.state,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: whatsappConversations.phone,
        set: {
          stage: transition.state.stage,
          market: transition.state.market,
          destination: transition.state.destination,
          goods: transition.state.goods,
          quantity: transition.state.quantity,
          optedOut: transition.state.optedOut,
          updatedAt: new Date(),
        },
      });

    await tx
      .update(whatsappInboundEvents)
      .set({ reply: response })
      .where(eq(whatsappInboundEvents.messageSid, input.messageSid));

    return { reply: response, duplicate: false };
  });
}

export function dispatcherKeyIsValid(receivedValue: string | undefined): boolean {
  const expectedValue = process.env.SOKO_DISPATCHER_API_KEY;
  if (!expectedValue || !receivedValue) return false;
  const expected = Buffer.from(expectedValue);
  const received = Buffer.from(receivedValue);
  return (
    expected.length === received.length &&
    timingSafeEqual(expected, received)
  );
}

export async function listBookings(status?: BookingStatus) {
  const query = db
    .select({
      bookingRef: whatsappBookings.bookingRef,
      phone: whatsappBookings.phone,
      market: whatsappBookings.market,
      destination: whatsappBookings.destination,
      goods: whatsappBookings.goods,
      quantity: whatsappBookings.quantity,
      status: whatsappBookings.status,
      createdAt: whatsappBookings.createdAt,
      updatedAt: whatsappBookings.updatedAt,
    })
    .from(whatsappBookings)
    .orderBy(desc(whatsappBookings.createdAt))
    .limit(100);
  return status
    ? db
        .select({
          bookingRef: whatsappBookings.bookingRef,
          phone: whatsappBookings.phone,
          market: whatsappBookings.market,
          destination: whatsappBookings.destination,
          goods: whatsappBookings.goods,
          quantity: whatsappBookings.quantity,
          status: whatsappBookings.status,
          createdAt: whatsappBookings.createdAt,
          updatedAt: whatsappBookings.updatedAt,
        })
        .from(whatsappBookings)
        .where(eq(whatsappBookings.status, status))
        .orderBy(desc(whatsappBookings.createdAt))
        .limit(100)
    : query;
}

const allowedTransitions: Record<BookingStatus, BookingStatus[]> = {
  awaiting_dispatch: ["confirmed", "cancelled"],
  confirmed: ["pickup", "cancelled"],
  pickup: ["in_transit", "cancelled"],
  in_transit: ["delivered"],
  delivered: [],
  cancelled: [],
};

export async function updateBookingStatus(
  bookingRef: string,
  nextStatus: BookingStatus,
): Promise<
  | { kind: "updated"; status: BookingStatus }
  | { kind: "not_found" }
  | { kind: "invalid_transition"; current: BookingStatus }
  | { kind: "conflict" }
> {
  return db.transaction(async (tx) => {
    const [booking] = await tx
      .select({
        id: whatsappBookings.id,
        status: whatsappBookings.status,
      })
      .from(whatsappBookings)
      .where(eq(whatsappBookings.bookingRef, bookingRef))
      .limit(1);

    if (!booking) return { kind: "not_found" };
    if (!allowedTransitions[booking.status].includes(nextStatus)) {
      return { kind: "invalid_transition", current: booking.status };
    }

    const [updatedBooking] = await tx
      .update(whatsappBookings)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(
        and(
          eq(whatsappBookings.id, booking.id),
          eq(whatsappBookings.status, booking.status),
        ),
      )
      .returning({ status: whatsappBookings.status });

    return updatedBooking
      ? { kind: "updated", status: updatedBooking.status }
      : { kind: "conflict" };
  });
}

export const bookingStatuses: BookingStatus[] = [
  "awaiting_dispatch",
  "confirmed",
  "pickup",
  "in_transit",
  "delivered",
  "cancelled",
];
