import { logger } from "../lib/logger";
import { hasGroqApiKey, transcribeSwahiliAudio } from "./ai";
import {
  handleWhatsAppMessage,
} from "./service";
import {
  VOICE_JOB_MAX_ATTEMPTS,
  claimNextWhatsAppVoiceJob,
  completeWhatsAppVoiceJob,
  failWhatsAppVoiceJob,
} from "./voice-jobs";
import {
  canSendWhatsAppMessages,
  downloadTwilioMedia,
  sendWhatsAppText,
} from "./twilio-voice";

let workerRunning = false;
let workerStarted = false;

async function processNextVoiceJobs(): Promise<void> {
  if (workerRunning || !hasGroqApiKey() || !canSendWhatsAppMessages()) return;
  workerRunning = true;
  try {
    while (hasGroqApiKey() && canSendWhatsAppMessages()) {
      const job = await claimNextWhatsAppVoiceJob();
      if (!job) break;
      try {
        if (job.attempts > VOICE_JOB_MAX_ATTEMPTS) {
          throw new Error("Voice note reached the retry limit.");
        }
        const media = await downloadTwilioMedia({
          url: job.mediaUrl,
          messageSid: job.messageSid,
          contentType: job.mediaContentType,
        });
        const transcript = await transcribeSwahiliAudio(media);
        const reply = transcript
          ? await handleWhatsAppMessage({
              messageSid: `VOICE-${job.messageSid}`,
              phone: job.phone,
              body: transcript,
            })
          : {
              reply:
                "Samahani, sikupata maneno kwenye ujumbe wako wa sauti. Tafadhali jaribu tena au tuma ujumbe wa maandishi.",
            };

        await sendWhatsAppText({
          to: job.phone,
          from: job.fromNumber,
          body: reply.reply,
        });
        await completeWhatsAppVoiceJob(job.messageSid);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown voice processing error.";
        const terminal = await failWhatsAppVoiceJob(
          job.messageSid,
          job.attempts,
          errorMessage,
        );
        logger.warn(
          { attempts: job.attempts, terminal, err: error },
          "WhatsApp voice note processing failed",
        );
        if (terminal) {
          try {
            await sendWhatsAppText({
              to: job.phone,
              from: job.fromNumber,
              body:
                "Samahani, sikuweza kusikiliza ujumbe wako wa sauti. Tafadhali jaribu tena au tuma ujumbe wa maandishi.",
            });
          } catch (sendError) {
            logger.error(
              { err: sendError },
              "Could not send the WhatsApp voice failure notice",
            );
          }
        } else {
          await new Promise((resolve) =>
            setTimeout(resolve, 1_000 * job.attempts),
          );
        }
      }
    }
  } catch (error) {
    logger.error({ err: error }, "WhatsApp voice worker iteration failed");
  } finally {
    workerRunning = false;
  }
}

export function startWhatsAppVoiceWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  void processNextVoiceJobs();
  const timer = setInterval(() => {
    void processNextVoiceJobs();
  }, 3_000);
  timer.unref();
  logger.info("WhatsApp voice-note worker started");
}
