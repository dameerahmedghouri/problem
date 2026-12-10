import * as Location from "expo-location";

export const NAWABSHAH_CENTER = {
  lat: 26.2442,
  lng: 68.41,
  label: "Nawabshah Center",
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => setTimeout(() => reject(new Error("GPS_TIMEOUT")), ms)),
  ]);
}

export async function getCurrentOrFallbackCoords(): Promise<{
  lat: number;
  lng: number;
  isLiveGps: boolean;
}> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      return { lat: NAWABSHAH_CENTER.lat, lng: NAWABSHAH_CENTER.lng, isLiveGps: false };
    }

    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown?.coords) {
      return {
        lat: Math.round(lastKnown.coords.latitude * 100000) / 100000,
        lng: Math.round(lastKnown.coords.longitude * 100000) / 100000,
        isLiveGps: true,
      };
    }

    const pos = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }),
      4500
    );

    return {
      lat: Math.round(pos.coords.latitude * 100000) / 100000,
      lng: Math.round(pos.coords.longitude * 100000) / 100000,
      isLiveGps: true,
    };
  } catch {
    return { lat: NAWABSHAH_CENTER.lat, lng: NAWABSHAH_CENTER.lng, isLiveGps: false };
  }
}
