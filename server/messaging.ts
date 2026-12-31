/**
 * Owner messaging: WhatsApp deep links (one-tap manual sending, no external
 * account needed) and optional automated sending through the Twilio
 * WhatsApp API (activated by setting the TWILIO_* environment variables).
 *
 * Phone normalization and wa.me link building live in shared/format.ts so
 * the client uses the exact same logic.
 */
export { normalizePkPhone, whatsappLink, whatsappShareLink } from "@shared/format";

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

  const { normalizePkPhone } = await import("@shared/format");
  const phone = normalizePkPhone(rawPhone);
  if (!phone) return { sent: false, error: "Invalid phone number." };

  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const token = process.env.TWILIO_AUTH_TOKEN!;
  const from = process.env.TWILIO_WHATSAPP_FROM!; // Use the provider-approved WhatsApp sender in E.164 format.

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
