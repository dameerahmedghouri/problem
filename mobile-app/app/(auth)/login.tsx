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
import { loginUser, resendOtpCode } from "../../src/api/auth";
import { useSession } from "../../src/store/session";

export default function LoginScreen() {
  const router = useRouter();
  const signIn = useSession((s) => s.signIn);

  const [phoneInput, setPhoneInput] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsOtpPhone, setNeedsOtpPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    setErrorMsg(null);
    setNeedsOtpPhone(null);

    const phone = normalizePkPhone(phoneInput);
    if (!phone.ok) {
      setErrorMsg(phone.error);
      return;
    }
    if (!password) {
      setErrorMsg("Password darj karein");
      return;
    }

    setLoading(true);
    try {
      const result = await loginUser({ phoneNumber: phone.value, password });
      await signIn(result.user, {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });
    } catch (err) {
      if (isAxiosError(err)) {
        const code = err.response?.data?.code;
        const msg = err.response?.data?.message;
        if (code === "PHONE_NOT_VERIFIED") {
          setNeedsOtpPhone(phone.value);
          setErrorMsg("Aap ka phone number abhi verify nahi hua. OTP verify karein.");
        } else {
          setErrorMsg(msg || "Login fail ho gaya. Number aur password check karein.");
        }
      } else {
        setErrorMsg("Network error: backend server reachable nahi hai.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoToOtp() {
    if (!needsOtpPhone) return;
    setLoading(true);
    try {
      await resendOtpCode(needsOtpPhone);
    } catch {
      // Even if cooldown is active, user can enter existing OTP
    } finally {
      setLoading(false);
      router.push({ pathname: "/(auth)/verify-otp", params: { phone: needsOtpPhone } });
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.brand}>PROBLEM</Text>
      <Text style={styles.subtitle}>Nawabshah Home Services — Login</Text>

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      {needsOtpPhone ? (
        <TouchableOpacity style={styles.secondaryBtn} onPress={handleGoToOtp} disabled={loading}>
          <Text style={styles.secondaryBtnText}>OTP Verify Karein ({needsOtpPhone})</Text>
        </TouchableOpacity>
      ) : null}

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

      <Text style={styles.label}>Password</Text>
      <TextInput
        style={styles.input}
        placeholder="••••••••"
        placeholderTextColor="#64748b"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#0b0f17" />
        ) : (
          <Text style={styles.primaryBtnText}>Login</Text>
        )}
      </TouchableOpacity>

      <Link href="/(auth)/register" style={styles.link}>
        Naya account banana hai? Register karein
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17", padding: 24, justifyContent: "center" },
  brand: { color: "#38bdf8", fontSize: 28, fontWeight: "800", letterSpacing: 1 },
  subtitle: { color: "#94a3b8", fontSize: 15, marginTop: 4, marginBottom: 24 },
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
  secondaryBtn: {
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#38bdf8",
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 12,
  },
  secondaryBtnText: { color: "#38bdf8", fontWeight: "600" },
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
