import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  FlatList,
  SafeAreaView,
  RefreshControl,
  Modal,
  Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import MLWatermark from "@/components/MLWatermark";
import { Colors, Spacing, Radius, Shadow } from '@/constants/theme';
import { API } from '@/constants/api';
import { useAuth } from '@/providers/AuthProvider';

interface User {
  id: number;
  fullName: string;
  phone: string;
  userCode: string;
  role: 'admin' | 'leader' | 'employee';
}

interface ShiftTemplate {
  id: number;
  name: string;
  startTime: string;
  endTime: string;
  isNightShift: boolean;
}

interface ShiftAssignment {
  id?: number;
  userId: number;
  shiftTemplateId: number;
  monthYear: string;
  fullName?: string;
  userCode?: string;
  shiftName?: string;
  startTime?: string;
  endTime?: string;
  overtimeHours?: number;
}

// Colors are a frontend-only display concern — the backend stores no color column,
// so each template's swatch is derived deterministically from its id.
const SHIFT_COLOR_PALETTE = ['#4F46E5', '#2196F3', '#FF6B35', '#059669', '#D97706', '#DB2777', '#7C3AED', '#0EA5E9'];
function colorForTemplate(id: number) {
  return SHIFT_COLOR_PALETTE[id % SHIFT_COLOR_PALETTE.length];
}

const MAX_OVERTIME = 5;

export default function AdminShiftAssignmentScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [assignments, setAssignments] = useState<ShiftAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [userShiftSelections, setUserShiftSelections] = useState<Record<number, number>>({});
  const [userOvertimeSelections, setUserOvertimeSelections] = useState<Record<number, number>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [pickerForUserId, setPickerForUserId] = useState<number | null>(null);

  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => (currentYear - 2 + i).toString());

  useEffect(() => {
    const now = new Date();
    setSelectedMonth(String(now.getMonth() + 1).padStart(2, '0'));
    setSelectedYear(String(now.getFullYear()));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (selectedMonth && selectedYear) {
        loadData();
      }
    }, [selectedMonth, selectedYear])
  );

  const loadData = async () => {
    try {
      setLoading(true);
      const monthYear = `${selectedMonth}/${selectedYear}`;

      const [usersRes, templatesRes, assignmentsRes] = await Promise.all([
        fetch(API.ADMIN.USERS, { headers: { "Authorization": `Bearer ${user?.token}` } }),
        fetch(API.SHIFT_TEMPLATES.LIST, { headers: { "Authorization": `Bearer ${user?.token}` } }),
        fetch(API.SHIFT_ASSIGNMENTS.LIST(monthYear), { headers: { "Authorization": `Bearer ${user?.token}` } }),
      ]);

      if (usersRes.ok) {
        const usersData = await usersRes.json();
        const employees = usersData.filter((u: User) => u.role === 'employee' || u.role === 'leader');
        setUsers(employees);

        const shiftSelections: Record<number, number> = {};
        const overtimeSelections: Record<number, number> = {};
        employees.forEach((u: User) => {
          shiftSelections[u.id] = 0;
          overtimeSelections[u.id] = 0;
        });
        setUserShiftSelections(shiftSelections);
        setUserOvertimeSelections(overtimeSelections);
      }

      if (templatesRes.ok) {
        setTemplates(await templatesRes.json());
      }

      if (assignmentsRes.ok) {
        const data = await assignmentsRes.json();

        const monthlyAssignments: ShiftAssignment[] = data.map((s: any) => ({
          id: s.id,
          userId: s.userId,
          shiftTemplateId: s.shiftTemplateId,
          monthYear: monthYear,
          fullName: s.fullName,
          userCode: s.userCode,
          shiftName: s.shiftName,
          startTime: s.startTime,
          endTime: s.endTime,
          overtimeHours: s.overtimeHours || 0
        }));

        setAssignments(monthlyAssignments);

        const shiftSelections: Record<number, number> = {};
        const overtimeSelections: Record<number, number> = {};
        monthlyAssignments.forEach((a: ShiftAssignment) => {
          if (a.userId) {
            shiftSelections[a.userId] = a.shiftTemplateId;
            overtimeSelections[a.userId] = a.overtimeHours || 0;
          }
        });
        setUserShiftSelections(prev => ({ ...prev, ...shiftSelections }));
        setUserOvertimeSelections(prev => ({ ...prev, ...overtimeSelections }));
      }
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Lỗi', 'Không thể tải dữ liệu');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const getShiftTemplateById = (id: number): ShiftTemplate | undefined => {
    return templates.find(t => t.id === id);
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const saveAssignments = async () => {
    try {
      setSaving(true);
      const monthYear = `${selectedMonth}/${selectedYear}`;

      const assignmentsList = Object.entries(userShiftSelections)
        .filter(([_, templateId]) => templateId > 0)
        .map(([userId, templateId]) => ({
          userId: parseInt(userId, 10),
          shiftTemplateId: templateId,
          targetId: null,
          overtimeHours: userOvertimeSelections[parseInt(userId, 10)] || 0
        }));

      if (assignmentsList.length === 0) {
        Alert.alert('Thông báo', 'Vui lòng chọn ca làm cho ít nhất 1 nhân viên');
        return;
      }

      const res = await fetch(API.SHIFT_ASSIGNMENTS.CREATE, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          "Authorization": `Bearer ${user?.token}`
        },
        body: JSON.stringify({ assignments: assignmentsList, monthYear })
      });

      if (res.ok) {
        const data = await res.json();
        Alert.alert('Thành công', data.message);
        loadData();
      } else {
        let errorMsg = 'Không thể lưu phân ca';
        try {
          const errorData = await res.json();
          errorMsg = errorData.error || errorMsg;
        } catch (e) {
          // ignore
        }
        console.error('Save assignments error response:', errorMsg);
        Alert.alert('Lỗi', errorMsg);
      }
    } catch (error) {
      console.error('Error saving assignments:', error);
      Alert.alert('Lỗi', 'Đã xảy ra lỗi: ' + (error as any)?.message);
    } finally {
      setSaving(false);
    }
  };

  const adjustOvertime = (userId: number, delta: number) => {
    setUserOvertimeSelections(prev => {
      const next = Math.max(0, Math.min(MAX_OVERTIME, (prev[userId] || 0) + delta));
      return { ...prev, [userId]: next };
    });
  };

  const pickerForUser = users.find(u => u.id === pickerForUserId) || null;

  const renderUserItem = ({ item }: { item: User }) => {
    const selectedTemplateId = userShiftSelections[item.id] || 0;
    const selectedTemplate = getShiftTemplateById(selectedTemplateId);
    const selectedOvertime = userOvertimeSelections[item.id] || 0;
    const color = selectedTemplate ? colorForTemplate(selectedTemplate.id) : Colors.textMuted;

    return (
      <View style={styles.userRow}>
        <Text style={styles.userName} numberOfLines={1}>{item.fullName}</Text>

        <TouchableOpacity
          style={[styles.shiftPill, selectedTemplate && { borderColor: color, backgroundColor: color + '15' }]}
          onPress={() => setPickerForUserId(item.id)}
        >
          {selectedTemplate ? (
            <>
              <View style={[styles.pillDot, { backgroundColor: color }]} />
              <Text style={[styles.shiftPillText, { color }]} numberOfLines={1}>
                {selectedTemplate.name} · {selectedTemplate.startTime.slice(0, 5)}-{selectedTemplate.endTime.slice(0, 5)}
              </Text>
            </>
          ) : (
            <Text style={styles.shiftPillPlaceholder}>Chưa chọn ca</Text>
          )}
        </TouchableOpacity>

        {selectedTemplateId > 0 && (
          <View style={styles.otStepper}>
            <TouchableOpacity
              style={styles.otBtn}
              onPress={() => adjustOvertime(item.id, -1)}
              disabled={selectedOvertime <= 0}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.otBtnText, selectedOvertime <= 0 && styles.otBtnTextDisabled]}>−</Text>
            </TouchableOpacity>
            <Text style={styles.otValue}>{selectedOvertime}h</Text>
            <TouchableOpacity
              style={styles.otBtn}
              onPress={() => adjustOvertime(item.id, 1)}
              disabled={selectedOvertime >= MAX_OVERTIME}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.otBtnText, selectedOvertime >= MAX_OVERTIME && styles.otBtnTextDisabled]}>+</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  if (!isAdmin && !isLeader) {
    return (
      <View style={styles.unauthorized}>
        <Ionicons name="shield-outline" size={48} color={Colors.danger} />
        <Text style={styles.unauthorizedText}>Không có quyền truy cập</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.secondary} />
        <Text style={styles.loadingText}>Đang tải dữ liệu...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <MLWatermark />
      <LinearGradient colors={Colors.gradientSecondary} style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={Colors.textInvert} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Phân ca làm</Text>
        <TouchableOpacity style={styles.syncButton} onPress={() => router.push('/admin-shift-templates' as any)}>
          <Ionicons name="settings-outline" size={20} color="#fff" />
        </TouchableOpacity>
      </LinearGradient>

      <View style={styles.monthSelector}>
        <View style={styles.pickerContainer}>
          <Text style={styles.pickerLabel}>Tháng</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pickerScroll}
            contentContainerStyle={styles.pickerContent}
          >
            {months.map(month => (
              <TouchableOpacity
                key={month}
                style={[
                  styles.pickerItem,
                  selectedMonth === month && styles.pickerItemActive
                ]}
                onPress={() => setSelectedMonth(month)}
              >
                <Text style={[
                  styles.pickerItemText,
                  selectedMonth === month && styles.pickerItemTextActive
                ]}>
                  {month}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <View style={styles.pickerContainer}>
          <Text style={styles.pickerLabel}>Năm</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pickerScroll}
            contentContainerStyle={styles.pickerContent}
          >
            {years.map(year => (
              <TouchableOpacity
                key={year}
                style={[
                  styles.pickerItem,
                  selectedYear === year && styles.pickerItemActive
                ]}
                onPress={() => setSelectedYear(year)}
              >
                <Text style={[
                  styles.pickerItemText,
                  selectedYear === year && styles.pickerItemTextActive
                ]}>
                  {year}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>

      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          Tháng {selectedMonth}/{selectedYear} • {users.length} nhân viên • {Object.values(userShiftSelections).filter(v => v > 0).length} đã phân ca
        </Text>
      </View>

      <FlatList
        data={users}
        renderItem={renderUserItem}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[Colors.secondary]} />
        }
      />

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.saveButton, saving && styles.saveButtonDisabled]}
          onPress={saveAssignments}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <Ionicons name="save-outline" size={20} color="#fff" />
              <Text style={styles.saveButtonText}>Lưu phân ca</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Shift picker — one shared bottom sheet, opened per-employee */}
      <Modal visible={pickerForUserId !== null} animationType="slide" transparent onRequestClose={() => setPickerForUserId(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setPickerForUserId(null)}>
          <View style={styles.pickerSheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.pickerSheetTitle}>
              Chọn ca cho {pickerForUser?.fullName ?? ''}
            </Text>
            <ScrollView style={{ maxHeight: 360 }}>
              <TouchableOpacity
                style={styles.pickerRow}
                onPress={() => {
                  if (pickerForUserId !== null) {
                    setUserShiftSelections(prev => ({ ...prev, [pickerForUserId]: 0 }));
                  }
                  setPickerForUserId(null);
                }}
              >
                <View style={[styles.pillDot, { backgroundColor: Colors.textMuted }]} />
                <Text style={styles.pickerRowText}>Chưa chọn ca</Text>
              </TouchableOpacity>
              {templates.map(template => (
                <TouchableOpacity
                  key={template.id}
                  style={styles.pickerRow}
                  onPress={() => {
                    if (pickerForUserId !== null) {
                      setUserShiftSelections(prev => ({ ...prev, [pickerForUserId]: template.id }));
                    }
                    setPickerForUserId(null);
                  }}
                >
                  <View style={[styles.pillDot, { backgroundColor: colorForTemplate(template.id) }]} />
                  <Text style={styles.pickerRowText}>{template.name}</Text>
                  <Text style={styles.pickerRowTime}>{template.startTime.slice(0, 5)} - {template.endTime.slice(0, 5)}</Text>
                </TouchableOpacity>
              ))}
              {templates.length === 0 && (
                <Text style={styles.pickerEmptyText}>Chưa có loại ca nào. Vào "Quản lý loại ca" để tạo.</Text>
              )}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  loadingText: { marginTop: 12, color: Colors.textMuted, fontSize: 15 },
  unauthorized: { flex: 1, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' },
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Platform.OS === 'ios' ? 0 : 20,
    paddingBottom: 12,
  },
  backButton: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  syncButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: Radius.sm
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Colors.textInvert },

  monthSelector: {
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border
  },
  pickerContainer: { marginBottom: Spacing.sm },
  pickerLabel: { fontSize: 13, color: Colors.textMuted, marginBottom: Spacing.sm, fontWeight: '600' },
  pickerScroll: { flexGrow: 0 },
  pickerContent: { gap: Spacing.sm },
  pickerItem: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: Colors.border
  },
  pickerItemActive: {
    backgroundColor: Colors.secondaryLight,
    borderColor: Colors.secondary
  },
  pickerItemText: { fontSize: 15, color: Colors.textMuted, fontWeight: '500' },
  pickerItemTextActive: { color: Colors.secondary, fontWeight: '700' },

  summary: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    backgroundColor: Colors.secondaryLight
  },
  summaryText: { fontSize: 14, color: Colors.secondary, fontWeight: '600' },

  list: { padding: Spacing.md, paddingBottom: 100, gap: Spacing.sm },

  // Compact single-row-per-employee layout (replaces the old multi-tier card)
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.xs,
  },
  userName: { flex: 1, fontSize: 14, fontWeight: '700', color: Colors.text },

  shiftPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 190,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  pillDot: { width: 8, height: 8, borderRadius: 4 },
  shiftPillText: { fontSize: 12, fontWeight: '700' },
  shiftPillPlaceholder: { fontSize: 12, color: Colors.textMuted, fontWeight: '600' },

  otStepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  otBtn: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    justifyContent: 'center', alignItems: 'center',
  },
  otBtnText: { fontSize: 15, fontWeight: '800', color: Colors.secondary, lineHeight: 18 },
  otBtnTextDisabled: { color: Colors.textDisabled },
  otValue: { fontSize: 12, fontWeight: '700', color: Colors.text, minWidth: 26, textAlign: 'center' },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: Spacing.md,
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.secondary,
    paddingVertical: 14,
    borderRadius: Radius.md,
    gap: Spacing.sm
  },
  saveButtonDisabled: { backgroundColor: Colors.textMuted },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // Shift picker bottom sheet
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  pickerSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  pickerSheetTitle: { fontSize: 15, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  pickerRowText: { flex: 1, fontSize: 14, fontWeight: '600', color: Colors.text },
  pickerRowTime: { fontSize: 12, color: Colors.textMuted },
  pickerEmptyText: { fontSize: 13, color: Colors.textMuted, textAlign: 'center', paddingVertical: 20 },
});
