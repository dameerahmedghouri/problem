import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  fetchCategories,
  fetchNearbyWorkers,
  NearbyWorker,
} from "../../../src/api/marketplace";
import { getCurrentOrFallbackCoords, NAWABSHAH_CENTER } from "../../../src/lib/location";
import { MapboxPinMap } from "../../../src/components/MapboxPinMap";
import { useSession } from "../../../src/store/session";

const RADII = [1, 3, 5, 10] as const;

export default function CustomerHomeScreen() {
  const router = useRouter();
  const user = useSession((s) => s.user);

  const [coords, setCoords] = useState({
    lat: NAWABSHAH_CENTER.lat,
    lng: NAWABSHAH_CENTER.lng,
    isLiveGps: false,
  });
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [showMap, setShowMap] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;
    void getCurrentOrFallbackCoords().then((res) => {
      if (mounted) setCoords(res);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategories,
  });

  const workersQuery = useQuery({
    queryKey: ["nearby-workers", coords.lat, coords.lng, radiusKm, selectedCategory],
    queryFn: () =>
      fetchNearbyWorkers({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        category: selectedCategory,
      }),
  });

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const workers = useMemo(() => workersQuery.data ?? [], [workersQuery.data]);

  const mapMarkers = useMemo(
    () => [
      { id: "me", lat: coords.lat, lng: coords.lng, title: "You", color: "34d399" },
      ...workers.map((w) => ({
        id: w.id,
        lat: w.approxLocation.lat,
        lng: w.approxLocation.lng,
        title: w.fullName,
        avatarUrl: (w as any).avatarUrl || "",
        color: "38bdf8",
      })),
    ],
    [coords.lat, coords.lng, workers]
  );

  function openWorkerProfile(workerId: string) {
    router.push(`/(customer)/worker/${workerId}` as never);
  }

  function openBookWorker(workerId: string) {
    router.push(`/(customer)/book/${workerId}` as never);
  }

  function renderWorkerCard({ item }: { item: NearbyWorker }) {
    return (
      <View style={styles.card}>
        <TouchableOpacity style={styles.cardTop} onPress={() => openWorkerProfile(item.id)}>
          {item.avatarUrl ? (
            <Image source={{ uri: item.avatarUrl }} style={styles.workerAvatar} />
          ) : (
            <View style={styles.workerAvatarPlaceholder}>
              <Text style={styles.workerAvatarInitial}>
                {(item.fullName?.[0] ?? "W").toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={styles.workerName}>{item.fullName}</Text>
              {item.isIdVerified ? <Text style={styles.verifiedPill}>✓ Verified</Text> : null}
            </View>
            <Text style={styles.workerMeta}>
              {item.category.replace("_", " ").toUpperCase()} • {item.experienceYears} yrs exp
            </Text>
            <Text style={styles.areaText}>
              {item.areaName} (~{item.approxLocation.lat}, {item.approxLocation.lng})
            </Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {item.distanceKm !== undefined ? `${item.distanceKm} km` : item.areaName}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.cardBottom}>
          <View style={{ gap: 2 }}>
            <Text style={styles.feeText}>Visit Fee: PKR {item.visitFeePkr}</Text>
            <Text style={styles.ratingText}>
              ★ {item.ratingAvg > 0 ? item.ratingAvg.toFixed(1) : "New"} ({item.totalReviews})
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity style={styles.profileBtn} onPress={() => openWorkerProfile(item.id)}>
              <Text style={styles.profileBtnText}>Profile</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.bookBtn} onPress={() => openBookWorker(item.id)}>
              <Text style={styles.bookBtnText}>Book Now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.greeting}>Salam, {user?.fullName ?? "Customer"}</Text>
          <Text style={styles.locationSub}>
            {coords.isLiveGps ? "Live GPS" : "Nawabshah"} • {workers.length} Workers ({radiusKm} km)
          </Text>
        </View>
        <TouchableOpacity style={styles.toggleBtn} onPress={() => setShowMap((v) => !v)}>
          <Text style={styles.toggleBtnText}>{showMap ? "Hide Map" : "Show Map"}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
      >
        <TouchableOpacity
          style={[styles.chip, !selectedCategory && styles.chipActive]}
          onPress={() => setSelectedCategory(undefined)}
        >
          <Text style={[styles.chipText, !selectedCategory && styles.chipTextActive]}>All</Text>
        </TouchableOpacity>
        {categories.map((cat) => {
          const active = selectedCategory === cat.slug;
          return (
            <TouchableOpacity
              key={cat.slug}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSelectedCategory(active ? undefined : cat.slug)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.radiusRow}>
        <Text style={styles.radiusLabel}>Radius:</Text>
        {RADII.map((r) => (
          <TouchableOpacity
            key={r}
            style={[styles.radiusPill, radiusKm === r && styles.radiusPillActive]}
            onPress={() => setRadiusKm(r)}
          >
            <Text style={[styles.radiusText, radiusKm === r && styles.radiusTextActive]}>
              {r} km
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {workersQuery.isLoading ? (
        <ActivityIndicator size="large" color="#38bdf8" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={workers}
          keyExtractor={(item) => item.id}
          renderItem={renderWorkerCard}
          ListHeaderComponent={
            showMap ? (
              <View style={{ marginBottom: 12 }}>
                <MapboxPinMap
                  lat={coords.lat}
                  lng={coords.lng}
                  markers={mapMarkers}
                  onSelectMarker={(workerId) => openWorkerProfile(workerId)}
                  height={185}
                />
              </View>
            ) : undefined
          }
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl
              refreshing={workersQuery.isRefetching}
              onRefresh={() => {
                void workersQuery.refetch();
              }}
              tintColor="#38bdf8"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={styles.emptyText}>
                {workersQuery.isError
                  ? "Workers load nahi ho sake. Network ya backend check karein."
                  : `Is radius (${radiusKm} km) mein abhi koi available worker nahi mila.`}
              </Text>
              <TouchableOpacity
                style={[styles.profileBtn, { marginTop: 10 }]}
                onPress={() => void workersQuery.refetch()}
              >
                <Text style={styles.profileBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  greeting: { color: "#f8fafc", fontSize: 18, fontWeight: "700" },
  locationSub: { color: "#94a3b8", fontSize: 12, marginTop: 2 },
  toggleBtn: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#38bdf8",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  toggleBtnText: { color: "#38bdf8", fontSize: 12, fontWeight: "700" },
  chipsScroll: { maxHeight: 44, marginTop: 6 },
  chip: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: "#0c2d48", borderColor: "#38bdf8" },
  chipText: { color: "#94a3b8", fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "#38bdf8" },
  radiusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  radiusLabel: { color: "#94a3b8", fontSize: 12 },
  radiusPill: {
    backgroundColor: "#151d2b",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#263349",
  },
  radiusPillActive: { backgroundColor: "#38bdf8", borderColor: "#38bdf8" },
  radiusText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  radiusTextActive: { color: "#0b0f17" },
  card: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  workerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "#38bdf8",
  },
  workerAvatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#0c2d48",
    borderWidth: 1.5,
    borderColor: "#38bdf8",
    justifyContent: "center",
    alignItems: "center",
  },
  workerAvatarInitial: { color: "#38bdf8", fontSize: 18, fontWeight: "800" },
  verifiedPill: {
    color: "#34d399",
    backgroundColor: "#064e3b",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  workerName: { color: "#f8fafc", fontSize: 16, fontWeight: "700" },
  workerMeta: { color: "#38bdf8", fontSize: 12, fontWeight: "600", marginTop: 2 },
  badge: {
    backgroundColor: "#0f2942",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: { color: "#7dd3fc", fontSize: 12, fontWeight: "700" },
  areaText: { color: "#94a3b8", fontSize: 12 },
  cardBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  feeText: { color: "#e2e8f0", fontSize: 13, fontWeight: "600" },
  ratingText: { color: "#fbbf24", fontSize: 13, fontWeight: "600" },
  bookBtn: {
    backgroundColor: "#38bdf8",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  bookBtnText: { color: "#0b0f17", fontWeight: "700", fontSize: 12 },
  profileBtn: {
    backgroundColor: "#0c2d48",
    borderWidth: 1,
    borderColor: "#38bdf8",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  profileBtnText: { color: "#38bdf8", fontWeight: "700", fontSize: 12 },
  centerBox: { padding: 28, alignItems: "center" },
  emptyText: { color: "#94a3b8", fontSize: 14, textAlign: "center" },
});
