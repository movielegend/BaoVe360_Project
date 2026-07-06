import React, { useState } from "react";
import { View, Text, TouchableOpacity, Platform, StyleSheet } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Colors } from "@/constants/theme";

// ── Helpers ───────────────────────────────────────────────────────────────
export function fmtYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
export function fmtHM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function parseYMD(s?: string | null): Date {
  if (!s) return new Date();
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`);
  return isNaN(d.getTime()) ? new Date() : d;
}
function parseHM(s?: string | null): Date {
  const d = new Date();
  const m = String(s || "").match(/^(\d{1,2}):(\d{2})/);
  if (m) { d.setHours(Number(m[1]), Number(m[2]), 0, 0); }
  return d;
}

const webInputStyle: any = {
  backgroundColor: Colors.surface,
  borderRadius: 10,
  padding: "10px 12px",
  color: Colors.text,
  fontSize: 14,
  border: `1px solid ${Colors.border}`,
  width: "100%",
  boxSizing: "border-box",
};

// ── DateField ─────────────────────────────────────────────────────────────
// value là chuỗi "YYYY-MM-DD" (hoặc ""). onChange trả về "YYYY-MM-DD".
export function DateField({
  value, onChange, placeholder = "Chọn ngày", minimumDate, maximumDate,
}: {
  value: string;
  onChange: (ymd: string) => void;
  placeholder?: string;
  minimumDate?: Date;
  maximumDate?: Date;
}) {
  const [show, setShow] = useState(false);
  const ymd = (value || "").slice(0, 10);

  if (Platform.OS === "web") {
    return (
      // @ts-ignore raw DOM input on web (react-native-web)
      <input
        type="date"
        value={ymd}
        min={minimumDate ? fmtYMD(minimumDate) : undefined}
        max={maximumDate ? fmtYMD(maximumDate) : undefined}
        onChange={(e: any) => onChange(e.target.value)}
        style={webInputStyle}
      />
    );
  }

  return (
    <>
      <TouchableOpacity style={styles.input} onPress={() => setShow(true)}>
        <Text style={{ color: ymd ? Colors.text : Colors.textMuted, fontSize: 14 }}>
          {ymd || placeholder}
        </Text>
      </TouchableOpacity>
      {show && (
        <DateTimePicker
          value={parseYMD(ymd)}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(event, selected) => {
            if (Platform.OS !== "ios") setShow(false);
            if (event.type === "set" && selected) onChange(fmtYMD(selected));
            else if (event.type === "dismissed") setShow(false);
          }}
        />
      )}
      {Platform.OS === "ios" && show && (
        <TouchableOpacity style={styles.doneBtn} onPress={() => setShow(false)}>
          <Text style={styles.doneText}>Xong</Text>
        </TouchableOpacity>
      )}
    </>
  );
}

// ── TimeField ─────────────────────────────────────────────────────────────
// value là chuỗi "HH:MM" (hoặc ""). onChange trả về "HH:MM".
export function TimeField({
  value, onChange, placeholder = "Chọn giờ",
}: {
  value: string;
  onChange: (hm: string) => void;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  const hm = value || "";

  if (Platform.OS === "web") {
    return (
      // @ts-ignore raw DOM input on web (react-native-web)
      <input
        type="time"
        value={hm}
        onChange={(e: any) => onChange(e.target.value)}
        style={webInputStyle}
      />
    );
  }

  return (
    <>
      <TouchableOpacity style={styles.input} onPress={() => setShow(true)}>
        <Text style={{ color: hm ? Colors.text : Colors.textMuted, fontSize: 14 }}>
          {hm || placeholder}
        </Text>
      </TouchableOpacity>
      {show && (
        <DateTimePicker
          value={parseHM(hm)}
          mode="time"
          is24Hour
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(event, selected) => {
            if (Platform.OS !== "ios") setShow(false);
            if (event.type === "set" && selected) onChange(fmtHM(selected));
            else if (event.type === "dismissed") setShow(false);
          }}
        />
      )}
      {Platform.OS === "ios" && show && (
        <TouchableOpacity style={styles.doneBtn} onPress={() => setShow(false)}>
          <Text style={styles.doneText}>Xong</Text>
        </TouchableOpacity>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: Colors.surface, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 12,
    borderWidth: 1, borderColor: Colors.border,
  },
  doneBtn: { alignSelf: "flex-end", paddingHorizontal: 16, paddingVertical: 8, marginTop: 4 },
  doneText: { fontSize: 14, color: Colors.secondary, fontWeight: "700" as const },
});
