import React from "react";
import { Stack } from "expo-router";
import { useBookingSocketSync } from "../../src/realtime/useBookingSocketSync";

export default function CustomerRootLayout() {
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
      <Stack.Screen name="worker/[id]" options={{ title: "Worker Profile" }} />
      <Stack.Screen name="book/[workerProfileId]" options={{ title: "Book Worker" }} />
      <Stack.Screen name="booking/[id]" options={{ title: "Booking Status" }} />
    </Stack>
  );
}
