import { Router, type IRouter, type Request, type Response } from "express";
import twilio from "twilio";
import type { BookingStatus } from "@workspace/db";
import {
  bookingStatuses,
  dispatcherKeyIsValid,
  handleWhatsAppMessage,
  listBookings,
  updateBookingStatus,
} from "../whatsapp/service";

const router: IRouter = Router();

function requestUrl(req: Request): string {
  return (
    process.env.TWILIO_WEBHOOK_URL ??
    `${req.protocol}://${req.get("host")}${req.originalUrl}`
  );
}

function sendTwiml(res: Response, message?: string) {
  const response = new twilio.twiml.MessagingResponse();
  if (message) response.message(message);
  res.status(200).type("text/xml").send(response.toString());
}

function requireDispatcher(req: Request, res: Response, next: () => void) {
  const authorization = req.get("authorization");
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const supplied = bearer ?? req.get("x-dispatcher-key");
  if (!process.env.SOKO_DISPATCHER_API_KEY) {
    res.status(503).json({ error: "Dispatcher access is not configured." });
    return;
  }
  if (!dispatcherKeyIsValid(supplied)) {
    res.status(401).json({ error: "Unauthorized." });
    return;
  }
  next();
}

router.get("/whatsapp/status", (_req, res) => {
  res.json({
    inboundWebhook: process.env.TWILIO_AUTH_TOKEN ? "ready" : "needs_setup",
    webhookUrlOverride: Boolean(process.env.TWILIO_WEBHOOK_URL),
    dispatcherApi: process.env.SOKO_DISPATCHER_API_KEY
      ? "ready"
      : "needs_setup",
  });
});

router.post("/whatsapp/webhook", async (req, res) => {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    res.status(503).json({ error: "WhatsApp webhook has not been configured." });
    return;
  }

  const signature = req.get("x-twilio-signature") ?? "";
  const isValid = twilio.validateRequest(
    authToken,
    signature,
    requestUrl(req),
    req.body as Record<string, string>,
  );
  if (!isValid) {
    res.status(403).json({ error: "Invalid Twilio signature." });
    return;
  }

  const messageSid =
    typeof req.body?.MessageSid === "string" ? req.body.MessageSid : "";
  const phone = typeof req.body?.From === "string" ? req.body.From : "";
  const body = typeof req.body?.Body === "string" ? req.body.Body : "";
  if (
    !/^SM[A-Za-z0-9]{32}$/.test(messageSid) ||
    !/^whatsapp:\+[1-9]\d{7,14}$/.test(phone) ||
    body.trim().length === 0 ||
    body.length > 1800
  ) {
    res.status(400).json({ error: "Invalid WhatsApp message payload." });
    return;
  }

  const result = await handleWhatsAppMessage({
    messageSid,
    phone,
    body,
  });
  sendTwiml(res, result.reply);
});

router.get("/whatsapp/dispatch/bookings", requireDispatcher, async (req, res) => {
  const rawStatus = req.query["status"];
  if (
    rawStatus !== undefined &&
    (typeof rawStatus !== "string" ||
      !bookingStatuses.includes(rawStatus as BookingStatus))
  ) {
    res.status(400).json({ error: "Unsupported booking status." });
    return;
  }
  res.json({
    bookings: await listBookings(
      typeof rawStatus === "string" ? (rawStatus as BookingStatus) : undefined,
    ),
  });
});

router.patch(
  "/whatsapp/dispatch/bookings/:bookingRef/status",
  requireDispatcher,
  async (req, res) => {
    const bookingRef =
      typeof req.params["bookingRef"] === "string"
        ? req.params["bookingRef"].toUpperCase()
        : "";
    const nextStatus = req.body?.status;
    if (
      !/^SM-[A-Z0-9]{8}$/.test(bookingRef) ||
      typeof nextStatus !== "string" ||
      !bookingStatuses.includes(nextStatus as BookingStatus)
    ) {
      res.status(400).json({ error: "Invalid booking reference or status." });
      return;
    }

    const result = await updateBookingStatus(
      bookingRef,
      nextStatus as BookingStatus,
    );
    if (result.kind === "not_found") {
      res.status(404).json({ error: "Booking not found." });
      return;
    }
    if (result.kind === "invalid_transition") {
      res.status(409).json({
        error: `Cannot change booking from ${result.current} to ${nextStatus}.`,
      });
      return;
    }
    if (result.kind === "conflict") {
      res.status(409).json({ error: "Booking changed; refresh and try again." });
      return;
    }
    res.json({ bookingRef, status: result.status });
  },
);

export default router;
