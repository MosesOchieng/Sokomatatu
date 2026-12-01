import { and, asc, eq, lt, or } from "drizzle-orm";
import {
  db,
  whatsappInboundEvents,
  whatsappVoiceJobs,
  type WhatsAppVoiceJob,
} from "@workspace/db";

export const VOICE_JOB_MAX_ATTEMPTS = 3;
export const VOICE_ACKNOWLEDGEMENT =
  "Nimepokea ujumbe wako wa sauti. Ninaisikiliza sasa, nitakujibu kwa Kiswahili muda mfupi ujao.";

export async function enqueueWhatsAppVoiceJob(input: {
  messageSid: string;
  phone: string;
  fromNumber: string;
  mediaUrl: string;
  mediaContentType: string;
}): Promise<"queued" | "duplicate"> {
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .insert(whatsappInboundEvents)
      .values({ messageSid: input.messageSid, reply: VOICE_ACKNOWLEDGEMENT })
      .onConflictDoNothing()
      .returning({ messageSid: whatsappInboundEvents.messageSid });
    if (!claimed) return "duplicate";

    await tx.insert(whatsappVoiceJobs).values({
      ...input,
      status: "pending",
    });
    return "queued";
  });
}

export async function claimNextWhatsAppVoiceJob(): Promise<WhatsAppVoiceJob | null> {
  const staleBefore = new Date(Date.now() - 10 * 60 * 1000);
  return db.transaction(async (tx) => {
    const [candidate] = await tx
      .select()
      .from(whatsappVoiceJobs)
      .where(
        or(
          eq(whatsappVoiceJobs.status, "pending"),
          and(
            eq(whatsappVoiceJobs.status, "processing"),
            lt(whatsappVoiceJobs.updatedAt, staleBefore),
          ),
        ),
      )
      .orderBy(asc(whatsappVoiceJobs.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!candidate) return null;

    const [claimed] = await tx
      .update(whatsappVoiceJobs)
      .set({
        status: "processing",
        attempts: candidate.attempts + 1,
        updatedAt: new Date(),
      })
      .where(eq(whatsappVoiceJobs.messageSid, candidate.messageSid))
      .returning();
    return claimed ?? null;
  });
}

export async function completeWhatsAppVoiceJob(
  messageSid: string,
): Promise<void> {
  await db
    .update(whatsappVoiceJobs)
    .set({
      status: "completed",
      mediaUrl: "",
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(whatsappVoiceJobs.messageSid, messageSid));
}

export async function failWhatsAppVoiceJob(
  messageSid: string,
  attempts: number,
  error: string,
): Promise<boolean> {
  const terminal = attempts >= VOICE_JOB_MAX_ATTEMPTS;
  await db
    .update(whatsappVoiceJobs)
    .set({
      status: terminal ? "failed" : "pending",
      ...(terminal ? { mediaUrl: "" } : {}),
      lastError: error.slice(0, 500),
      updatedAt: new Date(),
    })
    .where(eq(whatsappVoiceJobs.messageSid, messageSid));
  return terminal;
}
