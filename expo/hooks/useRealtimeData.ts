import { useCallback, useEffect } from 'react';
import { useSocket } from '@/providers/SocketProvider';

interface ShiftData {
  id: number;
  shiftCode: string;
  name: string;
  startTime: string;
  endTime: string;
  shiftDate: string;
  targetId: number | null;
  userId: number | null;
  status: "scheduled" | "confirmed" | "cancelled";
  targetName?: string | null;
  userFullName?: string | null;
  userCode?: string | null;
}

interface TargetData {
  id: number;
  targetCode: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  ratePerHour: number;
}

interface CheckInData {
  id: number;
  userId: number;
  targetId: number;
  checkType: "checkin" | "checkout";
  checkTime: string;
  lat: number;
  lng: number;
  photoUri?: string | null;
  originalPhotoUri?: string | null;
  displayPhotoUri?: string | null;
  userName?: string;
  targetName?: string;
  distanceMeters?: number;
}

interface RequestData {
  id: number;
  userId: number;
  requestType: "leave" | "swap" | "ot";
  title: string | null;
  description: string | null;
  requestDate: string | null;
  status: "pending" | "approved" | "rejected";
  createdAt?: string | null;
}

interface EquipmentData {
  id: number;
  equipmentCode: string;
  name: string;
  categoryName?: string | null;
  imageUrl?: string | null;
  status?: string;
  assignedToName?: string | null;
  conditionNote?: string | null;
}

interface UseRealtimeDataOptions {
  onShiftCreated?: (shift: ShiftData) => void;
  onShiftUpdated?: (shift: ShiftData) => void;
  onShiftDeleted?: (data: { id: number }) => void;
  onShiftAssignmentUpdated?: (data: { userId: number; monthYear: string }) => void;
  onTargetCreated?: (target: TargetData) => void;
  onTargetUpdated?: (target: TargetData) => void;
  onTargetDeleted?: (data: { id: number }) => void;
  onCheckInNew?: (checkIn: CheckInData) => void;
  onRequestCreated?: (request: RequestData) => void;
  onRequestUpdated?: (request: RequestData) => void;
  onEquipmentCreated?: (equipment: EquipmentData) => void;
  onEquipmentUpdated?: (equipment: EquipmentData) => void;
  onEquipmentDeleted?: (data: { id: number }) => void;
}

export const useRealtimeData = (options: UseRealtimeDataOptions = {}) => {
  const { socket, isConnected } = useSocket();

  const {
    onShiftCreated,
    onShiftUpdated,
    onShiftDeleted,
    onShiftAssignmentUpdated,
    onTargetCreated,
    onTargetUpdated,
    onTargetDeleted,
    onCheckInNew,
    onRequestCreated,
    onRequestUpdated,
    onEquipmentCreated,
    onEquipmentUpdated,
    onEquipmentDeleted,
  } = options;

  useEffect(() => {
    if (!socket) return;

    const handleShiftCreated = (shift: ShiftData) => {
      console.log('📡 Realtime: shift:created', shift);
      onShiftCreated?.(shift);
    };

    const handleShiftUpdated = (shift: ShiftData) => {
      console.log('📡 Realtime: shift:updated', shift);
      onShiftUpdated?.(shift);
    };

    const handleShiftDeleted = (data: { id: number }) => {
      console.log('📡 Realtime: shift:deleted', data);
      onShiftDeleted?.(data);
    };

    const handleTargetCreated = (target: TargetData) => {
      console.log('📡 Realtime: target:created', target);
      onTargetCreated?.(target);
    };

    const handleTargetUpdated = (target: TargetData) => {
      console.log('📡 Realtime: target:updated', target);
      onTargetUpdated?.(target);
    };

    const handleTargetDeleted = (data: { id: number }) => {
      console.log('📡 Realtime: target:deleted', data);
      onTargetDeleted?.(data);
    };

    const handleCheckInNew = (checkIn: CheckInData) => {
      console.log('📡 Realtime: checkin:new', checkIn);
      onCheckInNew?.(checkIn);
    };

    const handleRequestCreated = (request: RequestData) => {
      console.log('📡 Realtime: request:created', request);
      onRequestCreated?.(request);
    };

    const handleRequestUpdated = (request: RequestData) => {
      console.log('📡 Realtime: request:updated', request);
      onRequestUpdated?.(request);
    };

    const handleEquipmentCreated = (equipment: EquipmentData) => {
      console.log('📡 Realtime: equipment:created', equipment);
      onEquipmentCreated?.(equipment);
    };

    const handleEquipmentUpdated = (equipment: EquipmentData) => {
      console.log('📡 Realtime: equipment:updated', equipment);
      onEquipmentUpdated?.(equipment);
    };

    const handleShiftAssignmentUpdated = (data: { userId: number; monthYear: string }) => {
      console.log('📡 Realtime: shiftAssignment:updated', data);
      onShiftAssignmentUpdated?.(data);
    };

    const handleEquipmentDeleted = (data: { id: number }) => {
      console.log('📡 Realtime: equipment:deleted', data);
      onEquipmentDeleted?.(data);
    };

    socket.on('shift:created', handleShiftCreated);
    socket.on('shift:updated', handleShiftUpdated);
    socket.on('shift:deleted', handleShiftDeleted);
    socket.on('shiftAssignment:updated', handleShiftAssignmentUpdated);
    socket.on('target:created', handleTargetCreated);
    socket.on('target:updated', handleTargetUpdated);
    socket.on('target:deleted', handleTargetDeleted);
    socket.on('checkin:new', handleCheckInNew);
    socket.on('request:created', handleRequestCreated);
    socket.on('request:updated', handleRequestUpdated);
    socket.on('equipment:created', handleEquipmentCreated);
    socket.on('equipment:updated', handleEquipmentUpdated);
    socket.on('equipment:deleted', handleEquipmentDeleted);

    return () => {
      socket.off('shift:created', handleShiftCreated);
      socket.off('shift:updated', handleShiftUpdated);
      socket.off('shift:deleted', handleShiftDeleted);
      socket.off('shiftAssignment:updated', handleShiftAssignmentUpdated);
      socket.off('target:created', handleTargetCreated);
      socket.off('target:updated', handleTargetUpdated);
      socket.off('target:deleted', handleTargetDeleted);
      socket.off('checkin:new', handleCheckInNew);
      socket.off('request:created', handleRequestCreated);
      socket.off('request:updated', handleRequestUpdated);
      socket.off('equipment:created', handleEquipmentCreated);
      socket.off('equipment:updated', handleEquipmentUpdated);
      socket.off('equipment:deleted', handleEquipmentDeleted);
    };
  }, [
    socket,
    onShiftCreated,
    onShiftUpdated,
    onShiftDeleted,
    onShiftAssignmentUpdated,
    onTargetCreated,
    onTargetUpdated,
    onTargetDeleted,
    onCheckInNew,
    onRequestCreated,
    onRequestUpdated,
    onEquipmentCreated,
    onEquipmentUpdated,
    onEquipmentDeleted,
  ]);

  return { isConnected };
};
