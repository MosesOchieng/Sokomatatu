import twilio from "twilio";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const AUDIO_TYPES = new Map([
  ["audio/ogg", "ogg"],
  ["audio/opus", "ogg"],
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/mp4", "m4a"],
  ["audio/x-m4a", "m4a"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/webm", "webm"],
  ["audio/flac", "flac"],
  ["audio/aac", "aac"],
  ["audio/amr", "amr"],
]);

export function isSupportedVoiceContentType(value: string): boolean {
  return AUDIO_TYPES.has(value.split(";")[0]?.trim().toLowerCase() ?? "");
}

export function canSendWhatsAppMessages(): boolean {
  const hasAccountSid = Boolean(process.env.TWILIO_ACCOUNT_SID);
  const hasApiKey =
    Boolean(process.env.TWILIO_API_KEY_SID) &&
    Boolean(process.env.TWILIO_API_KEY_SECRET);
  const hasAuthToken = Boolean(process.env.TWILIO_AUTH_TOKEN);
  return hasAccountSid && (hasApiKey || hasAuthToken);
}

function twilioApiAuthorization(): string {
  const keySid = process.env.TWILIO_API_KEY_SID;
  const keySecret = process.env.TWILIO_API_KEY_SECRET;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (accountSid && keySid && keySecret) {
    return `Basic ${Buffer.from(`${keySid}:${keySecret}`).toString("base64")}`;
  }
  if (accountSid && authToken) {
    return `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`;
  }
  throw new Error("Twilio media authentication is not configured.");
}

export function isTrustedTwilioMediaUrl(
  rawUrl: string,
  expectedMessageSid?: string,
): boolean {
  try {
    const url = new URL(rawUrl);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "api.twilio.com" ||
      url.port ||
      url.username ||
      url.password
    ) {
      return false;
    }
    const match = url.pathname.match(
      /^\/2010-04-01\/Accounts\/(AC[A-Za-z0-9]{32})\/Messages\/((?:SM|MM)[A-Za-z0-9]{32})\/Media\/ME[A-Za-z0-9]{32}(?:\.json)?$/,
    );
    if (!match) return false;
    if (
      process.env.TWILIO_ACCOUNT_SID &&
      match[1] !== process.env.TWILIO_ACCOUNT_SID
    ) {
      return false;
    }
    return !expectedMessageSid || match[2] === expectedMessageSid;
  } catch {
    return false;
  }
}

export async function downloadTwilioMedia(input: {
  url: string;
  messageSid: string;
  contentType: string;
}): Promise<{ bytes: Buffer; contentType: string; fileName: string }> {
  const normalizedType = input.contentType
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  const extension = normalizedType ? AUDIO_TYPES.get(normalizedType) : undefined;
  if (!extension || !isTrustedTwilioMediaUrl(input.url, input.messageSid)) {
    throw new Error("Unsupported or untrusted Twilio voice media.");
  }

  const authorization = twilioApiAuthorization();
  const originalUrl = new URL(input.url);
  let response = await fetch(originalUrl, {
    headers: { Authorization: authorization, Accept: "audio/*" },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });

  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    if (!location) throw new Error("Twilio media redirect had no destination.");
    const redirectedUrl = new URL(location, originalUrl);
    if (
      redirectedUrl.protocol !== "https:" ||
      !["api.twilio.com", "media.twiliocdn.com"].includes(
        redirectedUrl.hostname,
      ) ||
      redirectedUrl.port ||
      redirectedUrl.username ||
      redirectedUrl.password
    ) {
      throw new Error("Twilio media redirected to an untrusted host.");
    }
    response = await fetch(redirectedUrl, {
      headers: {
        ...(redirectedUrl.hostname === "api.twilio.com"
          ? { Authorization: authorization }
          : {}),
        Accept: "audio/*",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  }

  if (!response.ok) {
    throw new Error(`Twilio media download returned HTTP ${response.status}.`);
  }
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > MAX_AUDIO_BYTES) {
    throw new Error("Twilio voice note exceeds the 25 MB transcription limit.");
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) {
    throw new Error("Twilio voice note is empty or exceeds 25 MB.");
  }
  return {
    bytes,
    contentType: normalizedType,
    fileName: `voice-note.${extension}`,
  };
}

export async function sendWhatsAppText(input: {
  to: string;
  from: string;
  body: string;
}): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const apiKeySid = process.env.TWILIO_API_KEY_SID;
  const apiKeySecret = process.env.TWILIO_API_KEY_SECRET;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM ?? input.from;

  if (!/^whatsapp:\+[1-9]\d{7,14}$/.test(input.to)) {
    throw new Error("Invalid WhatsApp recipient.");
  }
  if (!/^whatsapp:\+[1-9]\d{7,14}$/.test(from)) {
    throw new Error("Invalid WhatsApp sender.");
  }

  const client =
    accountSid && apiKeySid && apiKeySecret
      ? twilio(apiKeySid, apiKeySecret, { accountSid })
      : accountSid && authToken
        ? twilio(accountSid, authToken)
        : null;
  if (!client) {
    throw new Error("Twilio outbound messaging is not configured.");
  }

  await client.messages.create({ to: input.to, from, body: input.body });
}
