import React, { useState, useEffect } from 'react';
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
  Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import MLWatermark from "@/components/MLWatermark";
import Colors from '@/constants/colors';
import { API } from '@/constants/api';
import { useAuth } from '@/providers/AuthProvider';

interface User {
  id: number;
  fullName: string;
  phone: string;
  userCode: string;
  role: 'admin' | 'leader' | 'employee';
  team?: string;
}

interface ShiftTemplate {
  id: number;
  name: string;
  startTime: string;
  endTime: string;
  isNightShift: boolean;
  color: string;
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

const SHIFT_TEMPLATES: ShiftTemplate[] = [
  { id: 1, name: 'Ca sáng', startTime: '06:00', endTime: '14:00', isNightShift: false, color: '#2563EB' },
  { id: 2, name: 'Ca chiều', startTime: '14:00', endTime: '22:00', isNightShift: false, color: '#2196F3' },
  { id: 3, name: 'Ca đêm', startTime: '22:00', endTime: '06:00', isNightShift: true, color: '#FF6B35' },
];

const OVERTIME_OPTIONS = [0, 1, 2, 3, 4, 5];

export default function AdminShiftAssignmentScreen() {
  const { user, isAdmin, isLeader } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [assignments, setAssignments] = useState<ShiftAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [userShiftSelections, setUserShiftSelections] = useState<Record<number, number>>({});
  const [userOvertimeSelections, setUserOvertimeSelections] = useState<Record<number, number>>({});
  const [refreshing, setRefreshing] = useState(false);

  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => (currentYear - 2 + i).toString());

  useEffect(() => {
    const now = new Date();
    setSelectedMonth(String(now.getMonth() + 1).padStart(2, '0'));
    setSelectedYear(String(now.getFullYear()));
  }, []);

  useEffect(() => {
    if (selectedMonth && selectedYear) {
      loadData();
    }
  }, [selectedMonth, selectedYear]);

  const loadData = async () => {
    try {
      setLoading(true);
      const monthYear = `${selectedMonth}/${selectedYear}`;
      
      const usersRes = await fetch(API.ADMIN.USERS, { 
        headers: { "Authorization": `Bearer ${user?.token}` } 
      });
      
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
      
      const assignmentsRes = await fetch(API.SHIFT_ASSIGNMENTS.LIST(monthYear), { 
        headers: { "Authorization": `Bearer ${user?.token}` } 
      });
      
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
    return SHIFT_TEMPLATES.find(t => t.id === id);
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const syncShiftTemplates = async () => {
    try {
      const res = await fetch(`${API.BASE_URL}/shift-templates/sync`, {
        method: 'POST',
        headers: { "Authorization": `Bearer ${user?.token}` }
      });
      
      if (res.ok) {
        Alert.alert('Thành công', 'Đã đồng bộ giờ ca làm thành công! Vui lòng lưu phân ca lại một lần nữa.');
        loadData();
      } else {
        Alert.alert('Lỗi', 'Không thể đồng bộ giờ ca làm');
      }
    } catch (error) {
      console.error('Error syncing shift templates:', error);
      Alert.alert('Lỗi', 'Đã xảy ra lỗi: ' + (error as any)?.message);
    }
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
      
      console.log('Save assignments response status:', res.status);
      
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

  const getShiftColor = (templateId: number) => {
    const template = getShiftTemplateById(templateId);
    return template?.color || Colors.secondary;
  };

  const renderUserItem = ({ item }: { item: User }) => {
    const selectedTemplateId = userShiftSelections[item.id] || 0;
    const selectedTemplate = getShiftTemplateById(selectedTemplateId);
    const selectedOvertime = userOvertimeSelections[item.id] || 0;
    
    return (
      <View style={styles.userCard}>
        <View style={styles.userHeader}>
          <Text style={styles.userName}>{item.fullName}</Text>
        </View>
        
        <View style={styles.shiftSection}>
          <Text style={styles.sectionLabel}>Chọn ca làm</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shiftOptions}>
            {SHIFT_TEMPLATES.map(template => (
              <TouchableOpacity
                key={template.id}
                style={[
                styles.shiftOption,
                selectedTemplateId === template.id && {
                  borderColor: template.color,
                  backgroundColor: template.color + '20'
                }
              ]}
                onPress={() => {
                  setUserShiftSelections(prev => ({
                    ...prev,
                    [item.id]: selectedTemplateId === template.id ? 0 : template.id
                  }));
                }}
              >
                <Text style={[
                  styles.shiftOptionText,
                  selectedTemplateId === template.id && { color: template.color }
                ]}>
                  {template.name}
                </Text>
                <Text style={[
                  styles.shiftOptionTime,
                  selectedTemplateId === template.id && { color: template.color }
                ]}>
                  {template.startTime} - {template.endTime}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {selectedTemplateId > 0 && (
          <View style={styles.overtimeSection}>
            <Text style={styles.sectionLabel}>Tăng ca (giờ)</Text>
            <View style={styles.overtimeOptions}>
              {OVERTIME_OPTIONS.map(hours => (
                <TouchableOpacity
                  key={hours}
                  style={[
                    styles.overtimeOption,
                    selectedOvertime === hours && styles.overtimeOptionActive
                  ]}
                  onPress={() => {
                    setUserOvertimeSelections(prev => ({
                      ...prev,
                      [item.id]: hours
                    }));
                  }}
                >
                  <Text style={[
                    styles.overtimeOptionText,
                    selectedOvertime === hours && styles.overtimeOptionTextActive
                  ]}>
                    {hours}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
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
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Phân ca làm</Text>
        <TouchableOpacity style={styles.syncButton} onPress={syncShiftTemplates}>
          <Ionicons name="refresh" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.primary },
  loadingText: { marginTop: 12, color: Colors.textMuted, fontSize: 15 },
  unauthorized: { flex: 1, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  unauthorizedText: { color: Colors.danger, marginTop: 12, fontSize: 16 },
  
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 0 : 20,
    paddingBottom: 12,
    backgroundColor: Colors.primary
  },
  backButton: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  syncButton: { 
    width: 40, 
    height: 40, 
    justifyContent: 'center', 
    alignItems: 'center',
    backgroundColor: Colors.accent,
    borderRadius: 10
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Colors.text },
  
  monthSelector: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border
  },
  pickerContainer: { marginBottom: 8 },
  pickerLabel: { fontSize: 13, color: Colors.textMuted, marginBottom: 8, fontWeight: '600' },
  pickerScroll: { flexGrow: 0 },
  pickerContent: { gap: 8 },
  pickerItem: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: Colors.surfaceLight,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: Colors.border
  },
  pickerItemActive: { 
    backgroundColor: 'rgba(37,99,235,0.1)', 
    borderColor: Colors.secondary 
  },
  pickerItemText: { fontSize: 15, color: Colors.textMuted, fontWeight: '500' },
  pickerItemTextActive: { color: Colors.secondary, fontWeight: '700' },
  
  summary: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(37,99,235,0.1)'
  },
  summaryText: { fontSize: 14, color: Colors.secondary, fontWeight: '600' },
  
  list: { padding: 16, paddingBottom: 100 },
  userCard: {
    backgroundColor: Colors.surface,
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border
  },
  userHeader: {
    marginBottom: 12
  },
  userName: { fontSize: 16, fontWeight: '800', color: Colors.text },
  userCode: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  sectionLabel: { fontSize: 13, color: Colors.textMuted, marginBottom: 8, fontWeight: '600' },
  shiftSection: {
    marginBottom: 12
  },
  shiftOptions: { flexDirection: 'row', gap: 8 },
  shiftOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 2,
    borderColor: Colors.border,
    minWidth: 95,
    alignItems: 'center'
  },
  shiftOptionText: { fontSize: 12, color: Colors.textMuted, fontWeight: '700' },
  shiftOptionTime: { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  overtimeSection: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border
  },
  overtimeOptions: { flexDirection: 'row', gap: 8 },
  overtimeOption: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 2,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center'
  },
  overtimeOptionActive: {
    borderColor: Colors.secondary,
    backgroundColor: 'rgba(37,99,235,0.1)'
  },
  overtimeOptionText: { fontSize: 15, color: Colors.textMuted, fontWeight: '700' },
  overtimeOptionTextActive: { color: Colors.secondary, fontWeight: '800' },
  
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.secondary,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8
  },
  saveButtonDisabled: { backgroundColor: '#555' },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' }
});
