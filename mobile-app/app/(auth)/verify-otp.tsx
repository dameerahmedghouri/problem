import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { isAxiosError } from "axios";
import { verifyOtpCode, resendOtpCode } from "../../src/api/auth";
import { useSession } from "../../src/store/session";

export default function VerifyOtpScreen() {
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  const signIn = useSession((s) => s.signIn);

  const phoneNumber = phone ?? "";
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(60);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(
    "Backend terminal log mein 6-digit dev_otp_generated check karein."
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleVerify() {
    setErrorMsg(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setErrorMsg("6-digit OTP code darj karein");
      return;
    }

    setLoading(true);
    try {
      const result = await verifyOtpCode({ phoneNumber, otp: otp.trim() });
      await signIn(result.user, {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });
    } catch (err) {
      if (isAxiosError(err)) {
        setErrorMsg(err.response?.data?.message || "OTP verify nahi ho saka");
      } else {
        setErrorMsg("Network error");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (cooldown > 0 || !phoneNumber) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      await resendOtpCode(phoneNumber);
      setCooldown(60);
      setInfoMsg("Naya OTP bhej diya gaya hai — backend logs check karein.");
    } catch (err) {
      if (isAxiosError(err)) {
        setErrorMsg(err.response?.data?.message || "OTP dobara nahi bheja ja saka");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>OTP Verify Karein</Text>
      <Text style={styles.subtitle}>{phoneNumber}</Text>

      {infoMsg ? <Text style={styles.info}>{infoMsg}</Text> : null}
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <TextInput
        style={styles.otpInput}
        placeholder="123456"
        placeholderTextColor="#64748b"
        keyboardType="number-pad"
        maxLength={6}
        value={otp}
        onChangeText={setOtp}
      />

      <TouchableOpacity style={styles.primaryBtn} onPress={handleVerify} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#0b0f17" />
        ) : (
          <Text style={styles.primaryBtnText}>Verify & Continue</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.resendBtn}
        onPress={handleResend}
        disabled={cooldown > 0 || loading}
      >
        <Text style={[styles.resendText, cooldown > 0 && { opacity: 0.5 }]}>
          {cooldown > 0 ? `Resend OTP (${cooldown}s)` : "Resend OTP"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17", padding: 24, justifyContent: "center" },
  title: { color: "#f8fafc", fontSize: 24, fontWeight: "700" },
  subtitle: { color: "#38bdf8", fontSize: 15, marginTop: 4, marginBottom: 16 },
  info: {
    backgroundColor: "#0c2d48",
    color: "#bae6fd",
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 13,
  },
  error: {
    backgroundColor: "#451a1a",
    color: "#fca5a5",
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 13,
  },
  otpInput: {
    backgroundColor: "#151d2b",
    color: "#f8fafc",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    padding: 14,
    fontSize: 24,
    textAlign: "center",
    letterSpacing: 8,
  },
  primaryBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 20,
  },
  primaryBtnText: { color: "#0b0f17", fontWeight: "700", fontSize: 16 },
  resendBtn: { alignItems: "center", marginTop: 18 },
  resendText: { color: "#38bdf8", fontSize: 14, fontWeight: "600" },
});
