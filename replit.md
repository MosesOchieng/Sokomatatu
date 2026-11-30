# Soko Matatu

Soko Matatu helps market traders coordinate shared cargo rides through an interactive landing-page simulator and a Twilio-ready WhatsApp booking backend.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- WhatsApp setup: see `artifacts/api-server/WHATSAPP.md`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/soko-matatu/src/App.tsx` — landing page and local WhatsApp-style simulator
- `artifacts/api-server/src/whatsapp/` — WhatsApp booking conversation and persistence logic
- `artifacts/api-server/src/routes/whatsapp.ts` — signed Twilio webhook and dispatcher endpoints
- `lib/db/src/schema/whatsapp.ts` — persistent conversations, inbound event IDs and bookings
- `lib/api-spec/openapi.yaml` — API contract source

## Architecture decisions

- The public landing-page conversation remains a local demo and never sends a message.
- Twilio replies are returned as signed-webhook TwiML; dispatcher confirmation is required before a booking is treated as confirmed.
- Booking lookup is scoped to the sender's WhatsApp number; dispatcher operations require a separate secret.

## Product

- Traders can explore the shared cargo flow in a browser-based simulator.
- The Twilio backend can receive booking and tracking messages, store requests, and expose authenticated dispatcher status updates.

## User preferences

- Keep the “How it works” section as a simulator and build the Twilio bot backend separately.

## Gotchas

- Configure `TWILIO_WEBHOOK_URL` to the exact public webhook URL used in Twilio, or signature checks may fail behind a proxy.
- Live WhatsApp handling requires `TWILIO_AUTH_TOKEN`, a public HTTPS callback, and a configured Twilio WhatsApp sender.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
