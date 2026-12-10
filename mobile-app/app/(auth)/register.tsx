import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { Link, useRouter } from "expo-router";
import { isAxiosError } from "axios";
import { normalizePkPhone } from "../../src/lib/phone";
import { registerUser } from "../../src/api/auth";
import { AppRole } from "../../src/store/session";

export default function RegisterScreen() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AppRole>("customer");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleRegister() {
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg("Poora naam kam az kam 2 letters ka hona chahiye");
      return;
    }
    const phone = normalizePkPhone(phoneInput);
    if (!phone.ok) {
      setErrorMsg(phone.error);
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Password kam az kam 8 characters ka hona chahiye");
      return;
    }

    setLoading(true);
    try {
      await registerUser({
        fullName: fullName.trim(),
        phoneNumber: phone.value,
        password,
        role,
      });
      router.push({ pathname: "/(auth)/verify-otp", params: { phone: phone.value } });
    } catch (err) {
      if (isAxiosError(err)) {
        const status = err.response?.status;
        const serverMsg = err.response?.data?.message;
        const details = err.response?.data?.details;
        if (status) {
          setErrorMsg(
            `[${status}] ${serverMsg || "Request failed"}${details ? ` — ${JSON.stringify(details)}` : ""}`
          );
        } else {
          setErrorMsg(`Network Error (${err.message}). .env mein API URL check karein.`);
        }
      } else {
        setErrorMsg("Unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Naya Account Banayein</Text>
      <Text style={styles.subtitle}>Customer ya Worker ke taur par join karein</Text>

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <View style={styles.roleRow}>
        <TouchableOpacity
          style={[styles.roleChip, role === "customer" && styles.roleChipActive]}
          onPress={() => setRole("customer")}
        >
          <Text style={[styles.roleText, role === "customer" && styles.roleTextActive]}>
            Customer
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.roleChip, role === "worker" && styles.roleChipActive]}
          onPress={() => setRole("worker")}
        >
          <Text style={[styles.roleText, role === "worker" && styles.roleTextActive]}>
            Worker (Karigar)
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.label}>Full Name</Text>
      <TextInput
        style={styles.input}
        placeholder="Ali Raza"
        placeholderTextColor="#64748b"
        value={fullName}
        onChangeText={setFullName}
      />

      <Text style={styles.label}>Mobile Number</Text>
      <TextInput
        style={styles.input}
        placeholder="03001234567"
        placeholderTextColor="#64748b"
        keyboardType="phone-pad"
        autoCapitalize="none"
        value={phoneInput}
        onChangeText={setPhoneInput}
      />

      <Text style={styles.label}>Password (min 8 chars)</Text>
      <TextInput
        style={styles.input}
        placeholder="••••••••"
        placeholderTextColor="#64748b"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <TouchableOpacity style={styles.primaryBtn} onPress={handleRegister} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#0b0f17" />
        ) : (
          <Text style={styles.primaryBtnText}>OTP Bhejein & Register</Text>
        )}
      </TouchableOpacity>

      <Link href="/(auth)/login" style={styles.link}>
        Pehle se account hai? Login karein
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17", padding: 24, justifyContent: "center" },
  title: { color: "#f8fafc", fontSize: 24, fontWeight: "700" },
  subtitle: { color: "#94a3b8", fontSize: 14, marginTop: 4, marginBottom: 18 },
  roleRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  roleChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#263349",
    backgroundColor: "#151d2b",
    alignItems: "center",
  },
  roleChipActive: { borderColor: "#38bdf8", backgroundColor: "#0c2d48" },
  roleText: { color: "#94a3b8", fontWeight: "600" },
  roleTextActive: { color: "#38bdf8" },
  label: { color: "#cbd5e1", fontSize: 13, marginBottom: 6, marginTop: 10 },
  input: {
    backgroundColor: "#151d2b",
    color: "#f8fafc",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  primaryBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 22,
  },
  primaryBtnText: { color: "#0b0f17", fontWeight: "700", fontSize: 16 },
  error: {
    backgroundColor: "#451a1a",
    color: "#fca5a5",
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 13,
  },
  link: { color: "#38bdf8", textAlign: "center", marginTop: 20, fontSize: 14 },
});
