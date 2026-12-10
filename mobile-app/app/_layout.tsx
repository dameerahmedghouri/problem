import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "../src/lib/queryClient";
import { useSession } from "../src/store/session";
import { fetchCurrentUser } from "../src/api/auth";

function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);
  const hydrate = useSession((s) => s.hydrate);

  useEffect(() => {
    hydrate(() => fetchCurrentUser());
  }, [hydrate]);

  useEffect(() => {
    if (status === "hydrating") return;

    const topGroup = segments[0];
    const inAuthGroup = topGroup === "(auth)";
    const inCustomerGroup = topGroup === "(customer)";
    const inWorkerGroup = topGroup === "(worker)";

    if (status === "unauthenticated" || !user) {
      if (!inAuthGroup) {
        router.replace("/(auth)/login");
      }
      return;
    }

    if (user.role === "worker" && !inWorkerGroup) {
      router.replace("/(worker)");
    } else if (user.role === "customer" && !inCustomerGroup) {
      router.replace("/(customer)");
    }
  }, [status, user, segments, router]);

  if (status === "hydrating") {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#0b0f17" }}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthGate>
        <Stack screenOptions={{ headerShown: false }} />
      </AuthGate>
    </QueryClientProvider>
  );
}
