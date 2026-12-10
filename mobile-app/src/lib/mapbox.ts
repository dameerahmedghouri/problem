const MAPBOX_TOKEN = (process.env.EXPO_PUBLIC_MAPBOX_TOKEN ?? "").trim();

export function getMapboxToken(): string {
  return MAPBOX_TOKEN;
}

export function hasMapboxToken(): boolean {
  return MAPBOX_TOKEN.startsWith("pk.");
}

export async function searchMapboxPlaces(query: string): Promise<
  { id: string; placeName: string; lat: number; lng: number }[]
> {
  if (!hasMapboxToken() || query.trim().length < 2) return [];
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
    query.trim()
  )}.json?access_token=${encodeURIComponent(MAPBOX_TOKEN)}&limit=5&country=pk&proximity=68.41,26.2442`;

  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.features ?? []).map((f: any) => ({
    id: String(f.id),
    placeName: String(f.place_name),
    lng: Number(f.center?.[0] ?? 68.41),
    lat: Number(f.center?.[1] ?? 26.2442),
  }));
}

export async function reverseGeocodeMapbox(lat: number, lng: number): Promise<string | null> {
  if (!hasMapboxToken()) return null;
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${encodeURIComponent(
    MAPBOX_TOKEN
  )}&limit=1`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = await res.json();
  const place = json.features?.[0]?.place_name;
  return place ? String(place).split(",").slice(0, 2).join(", ") : null;
}
