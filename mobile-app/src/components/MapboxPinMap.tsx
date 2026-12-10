import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import {
  getMapboxToken,
  hasMapboxToken,
  reverseGeocodeMapbox,
  searchMapboxPlaces,
} from "../lib/mapbox";

export interface PinMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  color?: string;
  avatarUrl?: string;
}

interface MapboxPinMapProps {
  lat: number;
  lng: number;
  markers?: PinMarker[];
  editable?: boolean;
  onChangeCoords?: (next: { lat: number; lng: number; areaName?: string }) => void;
  onSelectMarker?: (id: string) => void;
  height?: number;
}

export function MapboxPinMap({
  lat,
  lng,
  markers = [],
  editable = false,
  onChangeCoords,
  onSelectMarker,
  height = 250,
}: MapboxPinMapProps) {
  const webRef = useRef<any>(null);
  const initialCenterRef = useRef({ lat, lng });
  const [mapReady, setMapReady] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [results, setResults] = useState<
    { id: string; placeName: string; lat: number; lng: number }[]
  >([]);
  const [searching, setSearching] = useState(false);

  const token = getMapboxToken();

  // Keep HTML static for token + editable so WebView never flashes/reloads when markers update
  const html = useMemo(() => {
    const initLat = initialCenterRef.current.lat;
    const initLng = initialCenterRef.current.lng;
    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <script src="https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.js"></script>
  <link href="https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.css" rel="stylesheet" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0b0f17; }
    .mapboxgl-ctrl-attrib { display: none !important; }
    .pin-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
      touch-action: manipulation;
      z-index: 20;
    }
    .worker-pin {
      width: 44px;
      height: 44px;
      border-radius: 22px;
      border: 2.5px solid #38bdf8;
      background: #0c2d48;
      color: #38bdf8;
      font-family: sans-serif;
      font-weight: 800;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      box-shadow: 0 3px 10px rgba(0,0,0,0.65);
    }
    .worker-pin img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      pointer-events: none;
    }
    .pin-label {
      margin-top: 3px;
      background: rgba(11, 15, 23, 0.9);
      color: #f8fafc;
      border: 1px solid #38bdf8;
      border-radius: 6px;
      padding: 1px 6px;
      font-family: sans-serif;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
      pointer-events: none;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = ${JSON.stringify(token)};
    const editable = ${JSON.stringify(editable)};
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [${initLng}, ${initLat}],
      zoom: 13
    });

    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

    let primaryMarker = null;
    if (editable) {
      primaryMarker = new mapboxgl.Marker({ color: '#38bdf8', draggable: true })
        .setLngLat([${initLng}, ${initLat}])
        .addTo(map);

      primaryMarker.on('dragend', () => {
        const pos = primaryMarker.getLngLat();
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pin', lat: pos.lat, lng: pos.lng }));
      });
      map.on('click', (e) => {
        primaryMarker.setLngLat([e.lngLat.lng, e.lngLat.lat]);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pin', lat: e.lngLat.lat, lng: e.lngLat.lng }));
      });
    }

    let activeMarkers = [];

    window.syncMapState = function(centerLat, centerLng, list) {
      if (editable) {
        if (primaryMarker) primaryMarker.setLngLat([centerLng, centerLat]);
        map.jumpTo({ center: [centerLng, centerLat] });
        return;
      }

      activeMarkers.forEach((mk) => mk.remove());
      activeMarkers = [];

      const seenCoords = {};
      const bounds = new mapboxgl.LngLatBounds();
      let pointCount = 0;

      (list || []).forEach((m) => {
        let markerLat = Number(m.lat);
        let markerLng = Number(m.lng);
        if (!Number.isFinite(markerLat) || !Number.isFinite(markerLng)) return;

        if (m.id === "me") {
          const meMarker = new mapboxgl.Marker({ color: '#34d399' })
            .setLngLat([markerLng, markerLat])
            .setPopup(new mapboxgl.Popup({ offset: 18 }).setText('You'))
            .addTo(map);
          activeMarkers.push(meMarker);
          bounds.extend([markerLng, markerLat]);
          pointCount++;
          return;
        }

        // Offset overlapping rounded coordinates slightly so multiple nearby workers remain visible
        const coordKey = markerLat.toFixed(3) + ',' + markerLng.toFixed(3);
        const dupIdx = seenCoords[coordKey] || 0;
        seenCoords[coordKey] = dupIdx + 1;
        if (dupIdx > 0) {
          const angle = dupIdx * 2.2;
          markerLat += Math.sin(angle) * 0.0012;
          markerLng += Math.cos(angle) * 0.0012;
        }

        const wrap = document.createElement('div');
        wrap.className = 'pin-wrap';

        const el = document.createElement('div');
        el.className = 'worker-pin';
        const initial = (m.title || 'W').charAt(0).toUpperCase();
        if (m.avatarUrl) {
          const img = document.createElement('img');
          img.src = m.avatarUrl;
          img.onerror = () => {
            el.innerHTML = '';
            el.textContent = initial;
          };
          el.appendChild(img);
        } else {
          el.textContent = initial;
        }

        const label = document.createElement('div');
        label.className = 'pin-label';
        label.textContent = (m.title || 'Worker').split(' ')[0];

        wrap.appendChild(el);
        wrap.appendChild(label);

        let touchStartX = 0;
        let touchStartY = 0;
        let lastFired = 0;
        const fireMarkerClick = (ev) => {
          ev.stopPropagation();
          const now = Date.now();
          if (now - lastFired < 350) return;
          lastFired = now;
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'marker_click', id: m.id }));
        };

        wrap.addEventListener('touchstart', (ev) => {
          const t = ev.changedTouches && ev.changedTouches[0];
          if (t) {
            touchStartX = t.clientX;
            touchStartY = t.clientY;
          }
        }, { passive: true });

        wrap.addEventListener('touchend', (ev) => {
          const t = ev.changedTouches && ev.changedTouches[0];
          if (t && Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) < 14) {
            fireMarkerClick(ev);
          }
        });

        wrap.addEventListener('click', fireMarkerClick);

        const workerMarker = new mapboxgl.Marker({ element: wrap, anchor: 'bottom' })
          .setLngLat([markerLng, markerLat])
          .addTo(map);
        activeMarkers.push(workerMarker);
        bounds.extend([markerLng, markerLat]);
        pointCount++;
      });

      if (pointCount > 1) {
        map.fitBounds(bounds, { padding: 48, maxZoom: 13.5, duration: 400 });
      } else {
        map.flyTo({ center: [centerLng, centerLat], zoom: 13, duration: 400 });
      }
    };

    window.movePin = function(nextLat, nextLng) {
      map.flyTo({ center: [nextLng, nextLat], zoom: 14.5 });
      if (primaryMarker) primaryMarker.setLngLat([nextLng, nextLat]);
    };

    map.on('load', () => {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map_ready' }));
    });
  </script>
</body>
</html>`;
  }, [token, editable]);

  useEffect(() => {
    if (!mapReady) return;
    const payloadMarkers = JSON.stringify(markers);
    webRef.current?.injectJavaScript(
      `window.syncMapState && window.syncMapState(${lat}, ${lng}, ${payloadMarkers}); true;`
    );
  }, [mapReady, lat, lng, markers]);

  async function handleWebMessage(event: any) {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === "map_ready") {
        setMapReady(true);
        return;
      }
      if (msg.type === "marker_click" && msg.id && onSelectMarker) {
        onSelectMarker(String(msg.id));
        return;
      }
      if (msg.type === "pin" && onChangeCoords) {
        const nextLat = Math.round(Number(msg.lat) * 100000) / 100000;
        const nextLng = Math.round(Number(msg.lng) * 100000) / 100000;
        const place = await reverseGeocodeMapbox(nextLat, nextLng);
        onChangeCoords({ lat: nextLat, lng: nextLng, areaName: place ?? undefined });
      }
    } catch {
      // ignore malformed messages
    }
  }

  async function handleSearch() {
    if (!searchText.trim()) return;
    setSearching(true);
    try {
      const places = await searchMapboxPlaces(searchText);
      setResults(places);
    } finally {
      setSearching(false);
    }
  }

  function selectPlace(p: { placeName: string; lat: number; lng: number }) {
    const nextLat = Math.round(p.lat * 100000) / 100000;
    const nextLng = Math.round(p.lng * 100000) / 100000;
    webRef.current?.injectJavaScript(`window.movePin && window.movePin(${nextLat}, ${nextLng}); true;`);
    onChangeCoords?.({
      lat: nextLat,
      lng: nextLng,
      areaName: p.placeName.split(",")[0],
    });
    setResults([]);
    setSearchText("");
  }

  return (
    <View style={styles.wrapper}>
      {editable && hasMapboxToken() ? (
        <View style={styles.searchOverlay}>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={16} color="#94a3b8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Area / City search (e.g. Nawabshah, Hyderabad)..."
              placeholderTextColor="#64748b"
              value={searchText}
              onChangeText={setSearchText}
              onSubmitEditing={() => void handleSearch()}
            />
            <TouchableOpacity style={styles.searchBtn} onPress={() => void handleSearch()}>
              {searching ? (
                <ActivityIndicator size="small" color="#0b0f17" />
              ) : (
                <Text style={styles.searchBtnText}>Search</Text>
              )}
            </TouchableOpacity>
          </View>
          {results.map((r) => (
            <TouchableOpacity key={r.id} style={styles.placeItem} onPress={() => selectPlace(r)}>
              <Ionicons name="location" size={14} color="#38bdf8" />
              <Text style={styles.placeText} numberOfLines={1}>
                {r.placeName}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {hasMapboxToken() ? (
        <View style={{ height, width: "100%" }}>
          {(() => {
            const WV: any = WebView;
            return (
              <WV
                ref={webRef}
                originWhitelist={["*"]}
                mixedContentMode="always"
                source={{ html, baseUrl: "https://api.mapbox.com" }}
                style={{ flex: 1, backgroundColor: "#0b0f17" }}
                onMessage={(e: any) => void handleWebMessage(e)}
                onLoadEnd={() => {
                  const payloadMarkers = JSON.stringify(markers);
                  webRef.current?.injectJavaScript(
                    `window.syncMapState && window.syncMapState(${lat}, ${lng}, ${payloadMarkers}); true;`
                  );
                }}
                javaScriptEnabled
                domStorageEnabled
              />
            );
          })()}
        </View>
      ) : (
        <View style={[styles.placeholderMap, { height }]}>
          <Ionicons name="map-outline" size={30} color="#38bdf8" />
          <Text style={styles.placeholderTitle}>Mapbox Token Missing</Text>
          <Text style={styles.placeholderHint}>
            mobile-app/.env mein EXPO_PUBLIC_MAPBOX_TOKEN=pk... set karein
          </Text>
        </View>
      )}

      <View style={styles.coordBar}>
        <Text style={styles.coordText}>
          {editable ? "Map par tap ya pin drag karein" : "Worker ki photo par tap karein"} •{" "}
          {lat.toFixed(4)}, {lng.toFixed(4)}
        </Text>
        <Text style={styles.liveTag}>Mapbox GL</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 14,
    overflow: "hidden",
  },
  searchOverlay: { padding: 10, backgroundColor: "#0f172a", gap: 6 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    paddingHorizontal: 10,
    gap: 8,
  },
  searchInput: { flex: 1, color: "#f8fafc", paddingVertical: 8, fontSize: 13 },
  searchBtn: {
    backgroundColor: "#38bdf8",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 7,
  },
  searchBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 12 },
  placeItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#151d2b",
    padding: 8,
    borderRadius: 8,
  },
  placeText: { color: "#e2e8f0", fontSize: 12, flex: 1 },
  placeholderMap: {
    backgroundColor: "#0c2238",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    gap: 6,
  },
  placeholderTitle: { color: "#38bdf8", fontWeight: "800", fontSize: 15 },
  placeholderHint: { color: "#94a3b8", fontSize: 12, textAlign: "center" },
  coordBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#0f172a",
  },
  coordText: { color: "#94a3b8", fontSize: 11, fontWeight: "600" },
  liveTag: { color: "#34d399", fontSize: 11, fontWeight: "700" },
});
