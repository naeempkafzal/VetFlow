/**
 * WhatsApp deep-link helper (mirrors server/messaging.ts).
 * The server already attaches `whatsappLink` to owner-message API responses;
 * this client copy lets the compose form build a live preview link too.
 */

export function normalizePkPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) digits = `92${digits.slice(1)}`;
  else if (digits.length === 10) digits = `92${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

export function whatsappLink(rawPhone: string, message: string): string | null {
  const phone = normalizePkPhone(rawPhone);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
