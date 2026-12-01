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
import { generateSwahiliAnswer } from "./ai";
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
  awaiting_dispatch: "Ombi limepokelewa; msafirishaji wa eneo lako atalihakiki.",
  confirmed: "Msafirishaji amethibitisha ombi lako. Fuata maelekezo ya kuchukua mizigo.",
  pickup: "Mizigo iko tayari kuchukuliwa. Kutana katika eneo mlilokubaliana sokoni.",
  in_transit: "Mizigo yako imerekodiwa kuwa safarini.",
  delivered: "Mizigo yako imewasilishwa. Asante kwa kusafiri pamoja.",
  cancelled: "Ombi hili limefutwa. Tuma BOOK kuomba usafiri mwingine.",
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
  const result = await db.transaction(async (tx) => {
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
      return { reply: existingEvent?.reply ?? "", duplicate: true, askAi: false };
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
    let askAi = false;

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
          ? `Kuna maombi mengine ${matchingCount} ya njia hii. Msafirishaji atachunguza kama yanaweza kuunganishwa.`
          : "Msafirishaji atachunguza kama kuna wafanyabiashara wengine wanaosafiri njia hiyo.";
      response = `Tumepokea ombi lako: ${bookingRef}.\nKutoka: ${current.market}\nKwenda: ${current.destination}\n${matchNote}\n\nMsafirishaji lazima athibitishe gari na nauli halisi kabla ya safari. Hakuna malipo yaliyokusanywa. Tuma TRACK kufuatilia.`;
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
        : "Sikupata ombi hilo kwa nambari hii ya WhatsApp. Hakiki nambari ya ombi, au tuma BOOK kuomba usafiri.";
    } else if (transition.intent.type === "ai_assist") {
      response = transition.intent.fallback;
      askAi = true;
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

    return { reply: response, duplicate: false, askAi };
  });

  if (result.duplicate || !result.askAi) {
    return { reply: result.reply, duplicate: result.duplicate };
  }

  const aiReply = await generateSwahiliAnswer({
    question: input.body,
    fallback: result.reply,
  });
  await db
    .update(whatsappInboundEvents)
    .set({ reply: aiReply })
    .where(eq(whatsappInboundEvents.messageSid, input.messageSid));
  return { reply: aiReply, duplicate: false };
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
