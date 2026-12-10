import { env } from "./env";

export function parseCorsOrigins(): true | string[] {
  const raw = env.CORS_ORIGINS.trim();
  if (!raw || raw === "*") {
    return true;
  }
  const list = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return list.length > 0 ? list : true;
}
