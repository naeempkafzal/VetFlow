/**
 * Owner messaging: WhatsApp deep links (one-tap manual sending, no external
 * account needed) and optional automated sending through the Twilio
 * WhatsApp API (activated by setting the TWILIO_* environment variables).
 */

/**
 * Normalizes a Pakistani phone number to the digits-only international form
 * WhatsApp expects (e.g. "+92 300 1234567" or "0300 1234567" -> "923001234567").
 * Returns null when the input is not a usable phone number.
 */
export function normalizePkPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = `92${digits.slice(1)}`; // 03xx -> 923xx
  else if (digits.length === 10) digits = `92${digits}`; // 3xx... -> 923xx...
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

/** Builds a wa.me deep link that opens WhatsApp with the message pre-filled. */
export function whatsappLink(rawPhone: string, message: string): string | null {
  const phone = normalizePkPhone(rawPhone);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// Optional automatic sending (Twilio WhatsApp API)
// ---------------------------------------------------------------------------

export function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_WHATSAPP_FROM,
  );
}

export interface SendResult {
  sent: boolean;
  notConfigured?: boolean;
  error?: string;
}

/**
 * Sends a WhatsApp message through the Twilio API when configured.
 * Returns notConfigured when the TWILIO_* variables are absent so callers
 * can fall back to the one-tap manual flow.
 */
export async function sendWhatsApp(rawPhone: string, message: string): Promise<SendResult> {
  if (!isTwilioConfigured()) return { sent: false, notConfigured: true };

  const phone = normalizePkPhone(rawPhone);
  if (!phone) return { sent: false, error: "Invalid phone number." };

  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const token = process.env.TWILIO_AUTH_TOKEN!;
  const from = process.env.TWILIO_WHATSAPP_FROM!; // e.g. "whatsapp:+14155238886"

  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: `whatsapp:+${phone}`,
        From: from,
        Body: message,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      return { sent: false, error: `Twilio error ${res.status}: ${text.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: (err as Error).message };
  }
}
