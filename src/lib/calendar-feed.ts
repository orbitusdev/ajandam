import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const encryptionAlgorithm = "aes-256-gcm";
const feedTimeZone = "Europe/Istanbul";

export type CalendarFeedProgram = {
  id: string;
  title: string;
  program_date: string;
  start_time: string;
  end_time: string;
  related_person: string | null;
  updated_at: string;
  label_name: string | null;
};

function getEncryptionKey() {
  const encodedKey = process.env.CALENDAR_FEED_ENCRYPTION_KEY;
  if (!encodedKey) {
    throw new Error("CALENDAR_FEED_ENCRYPTION_KEY is not configured.");
  }

  const key = Buffer.from(encodedKey, "base64");
  if (key.length !== 32 || key.toString("base64") !== encodedKey) {
    throw new Error("CALENDAR_FEED_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }

  return key;
}

export function createCalendarFeedToken() {
  return randomBytes(32).toString("base64url");
}

export function hashCalendarFeedToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function encryptCalendarFeedToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(encryptionAlgorithm, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptCalendarFeedToken(encryptedToken: string) {
  const [encodedIv, encodedTag, encodedCiphertext, ...unexpectedParts] =
    encryptedToken.split(".");
  if (!encodedIv || !encodedTag || !encodedCiphertext || unexpectedParts.length) {
    throw new Error("Stored calendar feed token is malformed.");
  }

  const iv = Buffer.from(encodedIv, "base64url");
  const authTag = Buffer.from(encodedTag, "base64url");
  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error("Stored calendar feed token is malformed.");
  }

  const decipher = createDecipheriv(encryptionAlgorithm, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldLine(line: string) {
  const folded: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const character of line) {
    const characterBytes = Buffer.byteLength(character, "utf8");
    if (currentBytes + characterBytes > 75) {
      folded.push(current);
      current = ` ${character}`;
      currentBytes = 1 + characterBytes;
    } else {
      current += character;
      currentBytes += characterBytes;
    }
  }

  folded.push(current);
  return folded.join("\r\n");
}

function getZonedUtcDate(date: string, time: string) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!dateMatch || !timeMatch) {
    throw new Error("Calendar feed contains an invalid date or time.");
  }

  const [, year, month, day] = dateMatch;
  const [, hour, minute, seconds = "00"] = timeMatch;
  const localParts = [year, month, day, hour, minute, seconds].map(Number);
  const localTimestamp = Date.UTC(
    localParts[0],
    localParts[1] - 1,
    localParts[2],
    localParts[3],
    localParts[4],
    localParts[5],
  );
  const parsedDate = new Date(localTimestamp);
  if (
    parsedDate.getUTCFullYear() !== localParts[0] ||
    parsedDate.getUTCMonth() !== localParts[1] - 1 ||
    parsedDate.getUTCDate() !== localParts[2] ||
    localParts[3] > 23 ||
    localParts[4] > 59 ||
    localParts[5] > 59
  ) {
    throw new Error("Calendar feed contains an invalid date or time.");
  }

  let timestamp = localTimestamp;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: feedTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const formattedParts = Object.fromEntries(
      formatter
        .formatToParts(new Date(timestamp))
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, Number(part.value)]),
    );
    const representedAsUtc = Date.UTC(
      formattedParts.year,
      formattedParts.month - 1,
      formattedParts.day,
      formattedParts.hour,
      formattedParts.minute,
      formattedParts.second,
    );
    const offset = representedAsUtc - timestamp;
    const adjustedTimestamp = localTimestamp - offset;
    if (adjustedTimestamp === timestamp) break;
    timestamp = adjustedTimestamp;
  }

  return new Date(timestamp).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function formatUtcTimestamp(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    throw new Error("Calendar feed contains an invalid update timestamp.");
  }
  return timestamp.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function createCalendarFeed(programs: CalendarFeedProgram[]) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OrbitusDev//Ajandam//TR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Ajandam - Program Takvimi",
    `X-WR-TIMEZONE:${feedTimeZone}`,
  ];

  for (const program of programs) {
    const description = [
      program.label_name ? `Etiket: ${program.label_name}` : null,
      program.related_person ? `İlgili personel: ${program.related_person}` : null,
    ]
      .filter((value): value is string => value !== null)
      .join("\n");
    const updatedAt = formatUtcTimestamp(program.updated_at);

    lines.push(
      "BEGIN:VEVENT",
      `UID:${program.id}@ajandam`,
      `DTSTAMP:${updatedAt}`,
      `LAST-MODIFIED:${updatedAt}`,
      `DTSTART:${getZonedUtcDate(program.program_date, program.start_time)}`,
      `DTEND:${getZonedUtcDate(program.program_date, program.end_time)}`,
      `SUMMARY:${escapeText(program.title)}`,
      ...(description ? [`DESCRIPTION:${escapeText(description)}`] : []),
      "STATUS:CONFIRMED",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
