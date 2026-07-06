/**
 * BaoVe360 — Tab 3: Đào tạo
 * E-Learning placeholder — Phase 2 implementation.
 */
import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Colors, Spacing, Radius, Shadow } from "@/constants/theme";
import {
  BookOpen, Play, Award, Target, Clock, ChevronRight,
  GraduationCap, ShieldCheck, Siren,
} from "lucide-react-native";

const COMING_SOON_MODULES = [
  {
    icon: ShieldCheck,
    color: "#0BB783",
    bg: "#E6FBF4",
    title: "An toàn bảo vệ",
    desc: "Quy trình tuần tra, xử lý tình huống",
    lessons: 8,
    duration: "4h 20m",
  },
  {
    icon: Siren,
    color: "#EF4444",
    bg: "#FEF2F2",
    title: "Xử lý sự cố",
    desc: "Phản ứng khẩn cấp, báo cáo sự cố",
    lessons: 5,
    duration: "2h 15m",
  },
  {
    icon: GraduationCap,
    color: "#4F46E5",
    bg: "#EEF2FF",
    title: "Kỹ năng nghiệp vụ",
    desc: "Giao tiếp, xử lý tình huống với khách",
    lessons: 6,
    duration: "3h 00m",
  },
  {
    icon: Target,
    color: "#F59E0B",
    bg: "#FFFBEB",
    title: "Đánh giá định kỳ",
    desc: "Bài kiểm tra năng lực định kỳ",
    lessons: 3,
    duration: "1h 30m",
  },
];

export default function LearningTab() {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <LinearGradient
        colors={["#F59E0B", "#D97706"]}
        style={styles.header}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      >
        <View style={styles.headerCircle1} />
        <View style={styles.headerCircle2} />
        <BookOpen size={36} color="rgba(255,255,255,0.9)" strokeWidth={1.5} />
        <Text style={styles.headerTitle}>Đào tạo</Text>
        <Text style={styles.headerSub}>Nâng cao nghiệp vụ bảo vệ chuyên nghiệp</Text>

        {/* Progress bar placeholder */}
        <View style={styles.progressWrap}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: "0%" }]} />
          </View>
          <Text style={styles.progressTxt}>0% hoàn thành</Text>
        </View>
      </LinearGradient>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {/* Coming soon banner */}
        <View style={styles.comingSoonBanner}>
          <View style={styles.comingSoonIcon}>
            <Play size={28} color={Colors.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.comingSoonTitle}>Sắp ra mắt</Text>
            <Text style={styles.comingSoonDesc}>
              Module đào tạo trực tuyến đang được phát triển và sẽ sớm ra mắt.
            </Text>
          </View>
        </View>

        {/* Module list */}
        <Text style={styles.sectionTitle}>Khóa học sắp tới</Text>
        {COMING_SOON_MODULES.map((m) => {
          const Icon = m.icon;
          return (
            <TouchableOpacity key={m.title} style={styles.moduleCard} activeOpacity={0.8} onPress={() => Alert.alert("Sắp ra mắt", `Khóa học "${m.title}" đang được phát triển và sẽ sớm ra mắt.`)}>
              <View style={[styles.moduleIcon, { backgroundColor: m.bg }]}>
                <Icon size={24} color={m.color} strokeWidth={1.8} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.moduleTitle}>{m.title}</Text>
                <Text style={styles.moduleDesc} numberOfLines={1}>{m.desc}</Text>
                <View style={styles.moduleMeta}>
                  <View style={styles.metaChip}>
                    <BookOpen size={11} color={Colors.textMuted} />
                    <Text style={styles.metaTxt}>{m.lessons} bài</Text>
                  </View>
                  <View style={styles.metaChip}>
                    <Clock size={11} color={Colors.textMuted} />
                    <Text style={styles.metaTxt}>{m.duration}</Text>
                  </View>
                </View>
              </View>
              <View style={styles.comingSoonChip}>
                <Text style={styles.comingSoonChipTxt}>Sắp có</Text>
              </View>
            </TouchableOpacity>
          );
        })}

        {/* Achievement placeholder */}
        <Text style={[styles.sectionTitle, { marginTop: Spacing.md }]}>Chứng chỉ của bạn</Text>
        <View style={styles.emptyAward}>
          <Award size={40} color={Colors.textLight} />
          <Text style={styles.emptyAwardTxt}>Chưa có chứng chỉ nào{"\n"}Hoàn thành khóa học để nhận chứng chỉ</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  // Header
  header: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
    paddingTop: Spacing.md,
    alignItems: "center",
    gap: Spacing.xs,
    overflow: "hidden",
  },
  headerCircle1: {
    position: "absolute", top: -50, right: -50,
    width: 180, height: 180, borderRadius: 90,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  headerCircle2: {
    position: "absolute", bottom: -30, left: -30,
    width: 120, height: 120, borderRadius: 60,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.3 },
  headerSub:   { fontSize: 13, color: "rgba(255,255,255,0.75)", textAlign: "center" },
  progressWrap: { width: "100%", marginTop: Spacing.sm, gap: 4 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: "#fff", borderRadius: 3 },
  progressTxt: { fontSize: 12, color: "rgba(255,255,255,0.8)", fontWeight: "500" },

  // Body
  body: { padding: Spacing.md, paddingBottom: 100, gap: Spacing.sm },

  // Coming soon banner
  comingSoonBanner: {
    flexDirection: "row", alignItems: "center", gap: Spacing.md,
    backgroundColor: Colors.warningLight,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.warning + "40",
    marginBottom: Spacing.sm,
  },
  comingSoonIcon: {
    width: 52, height: 52, borderRadius: Radius.md,
    backgroundColor: "#fff",
    alignItems: "center", justifyContent: "center",
    ...Shadow.xs,
  },
  comingSoonTitle: { fontSize: 15, fontWeight: "700", color: Colors.text, marginBottom: 3 },
  comingSoonDesc: { fontSize: 13, color: Colors.textMuted, lineHeight: 18 },

  // Section
  sectionTitle: { fontSize: 16, fontWeight: "700", color: Colors.text, marginTop: Spacing.xs },

  // Module card
  moduleCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    ...Shadow.xs,
    opacity: 0.8,
  },
  moduleIcon: { width: 52, height: 52, borderRadius: Radius.md, alignItems: "center", justifyContent: "center" },
  moduleTitle: { fontSize: 14, fontWeight: "700", color: Colors.text },
  moduleDesc: { fontSize: 12, color: Colors.textMuted },
  moduleMeta: { flexDirection: "row", gap: Spacing.sm, marginTop: 2 },
  metaChip: { flexDirection: "row", alignItems: "center", gap: 3 },
  metaTxt: { fontSize: 11, color: Colors.textMuted, fontWeight: "500" },
  comingSoonChip: {
    paddingHorizontal: Spacing.sm, paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Colors.warningLight,
  },
  comingSoonChipTxt: { fontSize: 10, color: Colors.warning, fontWeight: "700" },

  // Empty award
  emptyAward: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    alignItems: "center",
    gap: Spacing.sm,
    ...Shadow.xs,
  },
  emptyAwardTxt: { fontSize: 13, color: Colors.textMuted, textAlign: "center", lineHeight: 20 },
});
