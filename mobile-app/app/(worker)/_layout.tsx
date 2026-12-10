import React from "react";
import { Stack } from "expo-router";
import { useBookingSocketSync } from "../../src/realtime/useBookingSocketSync";

export default function WorkerRootLayout() {
  useBookingSocketSync();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#0b0f17" },
        headerTintColor: "#f8fafc",
        contentStyle: { backgroundColor: "#0b0f17" },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ title: "Edit Profile & Rates" }} />
      <Stack.Screen name="booking/[id]" options={{ title: "Job Details" }} />
    </Stack>
  );
}
