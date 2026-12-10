export function normalizePkPhone(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (/^\+923\d{9}$/.test(cleaned)) {
    return { ok: true, value: cleaned };
  }
  if (/^923\d{9}$/.test(cleaned)) {
    return { ok: true, value: `+${cleaned}` };
  }
  if (/^03\d{9}$/.test(cleaned)) {
    return { ok: true, value: `+92${cleaned.slice(1)}` };
  }
  return {
    ok: false,
    error: "Valid Pakistani number likhein (e.g. 03001234567 ya +923001234567)",
  };
}
