/**
 * Client-side WhatsApp helpers — thin re-export of the shared formatting
 * engine so the UI uses the exact same logic as the server.
 */
export {
  normalizePkPhone,
  whatsappLink,
  whatsappShareLink,
  formatPKR,
  formatBillNumber,
  formatDate,
  formatDateTime,
  balanceDue,
  computeBillStatus,
  buildReceiptText,
  money,
  type ReceiptBill,
  type ReceiptPaymentDetails,
} from "@shared/format";
