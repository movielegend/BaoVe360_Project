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
  photoUri?: string;
  userName?: string;
  targetName?: string;
  distanceMeters?: number;
}

interface UseRealtimeDataOptions {
  onShiftCreated?: (shift: ShiftData) => void;
  onShiftUpdated?: (shift: ShiftData) => void;
  onShiftDeleted?: (data: { id: number }) => void;
  onTargetCreated?: (target: TargetData) => void;
  onTargetUpdated?: (target: TargetData) => void;
  onTargetDeleted?: (data: { id: number }) => void;
  onCheckInNew?: (checkIn: CheckInData) => void;
}

export const useRealtimeData = (options: UseRealtimeDataOptions = {}) => {
  const { socket, isConnected } = useSocket();

  const {
    onShiftCreated,
    onShiftUpdated,
    onShiftDeleted,
    onTargetCreated,
    onTargetUpdated,
    onTargetDeleted,
    onCheckInNew,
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

    socket.on('shift:created', handleShiftCreated);
    socket.on('shift:updated', handleShiftUpdated);
    socket.on('shift:deleted', handleShiftDeleted);
    socket.on('target:created', handleTargetCreated);
    socket.on('target:updated', handleTargetUpdated);
    socket.on('target:deleted', handleTargetDeleted);
    socket.on('checkin:new', handleCheckInNew);

    return () => {
      socket.off('shift:created', handleShiftCreated);
      socket.off('shift:updated', handleShiftUpdated);
      socket.off('shift:deleted', handleShiftDeleted);
      socket.off('target:created', handleTargetCreated);
      socket.off('target:updated', handleTargetUpdated);
      socket.off('target:deleted', handleTargetDeleted);
      socket.off('checkin:new', handleCheckInNew);
    };
  }, [
    socket,
    onShiftCreated,
    onShiftUpdated,
    onShiftDeleted,
    onTargetCreated,
    onTargetUpdated,
    onTargetDeleted,
    onCheckInNew,
  ]);

  return { isConnected };
};
