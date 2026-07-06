import { Colors, Shadow } from "@/constants/theme";
import React, { useState, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Modal } from "react-native";
import { ChevronLeft, X } from "lucide-react-native";
import {
  buildMonthGrid,
  formatDateKeyDisplay,
  getVietnamTodayKey,
  parseShiftDateKey,
} from "@/utils/dateTime";

type Props = {
  visible: boolean;
  value: string;
  onSelect: (dateKey: string, display: string) => void;
  onClose: () => void;
  title?: string;
};

export default function VnCalendarPicker({ visible, value, onSelect, onClose, title = "Chọn ngày" }: Props) {
  const today = getVietnamTodayKey();
  const initial = parseShiftDateKey(value) || today;
  const [y, m] = initial.split("-").map(Number);
  const [viewYear, setViewYear] = useState(y);
  const [viewMonth, setViewMonth] = useState(m);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const selectedKey = parseShiftDateKey(value);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((yr) => yr - 1);
    } else setViewMonth((mo) => mo - 1);
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((yr) => yr + 1);
    } else setViewMonth((mo) => mo + 1);
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12}>
              <X size={22} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.monthRow}>
            <TouchableOpacity onPress={prevMonth} style={styles.navBtn}>
              <ChevronLeft size={20} color={Colors.text} />
            </TouchableOpacity>
            <Text style={styles.monthLabel}>
              Tháng {viewMonth}/{viewYear}
            </Text>
            <TouchableOpacity onPress={nextMonth} style={styles.navBtn}>
              <ChevronLeft size={20} color={Colors.text} style={{ transform: [{ rotate: "180deg" }] }} />
            </TouchableOpacity>
          </View>

          <View style={styles.weekRow}>
            {["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((d, i) => (
              <Text key={`wd-${i}`} style={styles.weekDay}>
                {d}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((cell) => {
              if (cell.empty) {
                return <View key={cell.key} style={styles.cell} />;
              }
              const isSelected = cell.key === selectedKey;
              const isToday = cell.key === today;
              return (
                <TouchableOpacity
                  key={cell.key}
                  style={[
                    styles.cell,
                    isSelected && styles.cellSelected,
                    isToday && !isSelected && styles.cellToday,
                  ]}
                  onPress={() => {
                    onSelect(cell.key, formatDateKeyDisplay(cell.key));
                    onClose();
                  }}
                >
                  <Text style={[styles.cellText, isSelected && styles.cellTextSelected]}>{cell.day}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={styles.todayBtn}
            onPress={() => {
              onSelect(today, formatDateKeyDisplay(today));
              onClose();
            }}
          >
            <Text style={styles.todayBtnText}>Hôm nay ({formatDateKeyDisplay(today)})</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.sm,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: "800" as const, color: Colors.text },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  monthLabel: { fontSize: 15, fontWeight: "700" as const, color: Colors.text },
  weekRow: { flexDirection: "row", marginBottom: 4 },
  weekDay: {
    width: "14.28%",
    textAlign: "center",
    fontSize: 11,
    fontWeight: "600" as const,
    color: Colors.textMuted,
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: "14.28%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    marginVertical: 2,
  },
  cellSelected: { backgroundColor: Colors.secondary },
  cellToday: { borderWidth: 1, borderColor: Colors.secondary },
  cellText: { fontSize: 14, fontWeight: "600" as const, color: Colors.text },
  cellTextSelected: { color: "#fff" },
  todayBtn: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    alignItems: "center",
  },
  todayBtnText: { fontSize: 14, fontWeight: "600" as const, color: Colors.secondary },
});
