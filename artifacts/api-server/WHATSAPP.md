# Twilio WhatsApp backend

The API server accepts signed Twilio WhatsApp webhooks at:

`POST /api/whatsapp/webhook`

It keeps conversation state and bookings in PostgreSQL, confirms a request
before saving it, and replies through TwiML. It does not automatically dispatch
a driver or collect payment. A same-route request count is only a lead for a
dispatcher to review; it is not a confirmed match or fare.

## Configure Twilio

1. Add `TWILIO_AUTH_TOKEN` as a Replit Secret. The backend uses it to verify
   `X-Twilio-Signature`; it never needs the token to appear in application code.
2. Set `TWILIO_WEBHOOK_URL` as a non-secret environment variable to the exact
   public callback URL, ending in `/api/whatsapp/webhook`.
3. In the Twilio WhatsApp sender or Sandbox settings, set the incoming-message
   webhook to that same URL and choose `POST`.
4. Set `SOKO_DISPATCHER_API_KEY` as a Replit Secret before using the private
   dispatcher endpoints below.
5. Apply the development schema with
   `pnpm --filter @workspace/db run push`. Replit Publish handles the managed
   production schema when the app is published.

The bot sends its immediate replies in the webhook's TwiML response. It does
not need an Account SID or a WhatsApp sender number in application secrets for
that flow. Configure a Twilio-approved sender and complete any WhatsApp
business verification required by Twilio before using a production number.

## Conversation

- `BOOK` or `1`: asks for market, destination, goods and quantity, then requires
  `CONFIRM` before creating a booking.
- `TRACK` or `2`: looks up a booking only for the WhatsApp number that created it.
- `CANCEL`: clears an unfinished request.
- `STOP` / `START`: opts out and opts back in.

Every saved booking starts as `awaiting_dispatch`. Actual vehicle and fare must
be confirmed by a local dispatcher; the example KES 150 fare on the landing
page is not charged or promised by this bot.

## Dispatcher endpoints

Both endpoints require `Authorization: Bearer <SOKO_DISPATCHER_API_KEY>` (or
the `x-dispatcher-key` header).

- `GET /api/whatsapp/dispatch/bookings` — latest 100 bookings. Add
  `?status=awaiting_dispatch` to filter.
- `PATCH /api/whatsapp/dispatch/bookings/SM-AB12CD34/status` with JSON
  `{"status":"confirmed"}` — move a booking to the next allowed status.

Allowed path: `awaiting_dispatch → confirmed → pickup → in_transit → delivered`.
Bookings may be cancelled before they reach `in_transit`. Traders can message
`TRACK` at any time to read the latest saved status. This first backend does not
send proactive status messages outside an inbound WhatsApp conversation.

`GET /api/whatsapp/status` reports whether the webhook and dispatcher
configuration are present without returning secret values.
