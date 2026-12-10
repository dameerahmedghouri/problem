import { AppError } from "../errors/AppError";

// Normalizes Pakistani numbers (03001234567, 923001234567, +923001234567) to +923001234567
export function normalizePkPhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (/^\+923\d{9}$/.test(cleaned)) return cleaned;
  if (/^923\d{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^03\d{9}$/.test(cleaned)) return `+92${cleaned.slice(1)}`;
  throw new AppError("Enter a valid Pakistani mobile number (e.g. 03001234567 or +923001234567)", 400, "INVALID_PHONE");
}
