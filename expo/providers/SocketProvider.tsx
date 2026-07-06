import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthProvider';

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  connect: () => void;
  disconnect: () => void;
  emit: (event: string, ...args: any[]) => void;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

const getSocketBaseUrl = (): string => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL;
  if (apiUrl) {
    return apiUrl.replace(/\/api$/, '').replace(/\/$/, '');
  }

  if (Platform.OS === "web") {
    return "http://localhost:3001";
  }

  const expoHost = Constants.expoConfig?.hostUri;
  if (expoHost) {
    const normalizedHost = expoHost.replace(/^https?:\/\//, '');
    const host = normalizedHost.split(':')[0];
    return `http://${host}:3001`;
  }

  return "http://localhost:3001";
};

// Teardown a socket fully — remove all listeners and disconnect.
// Called before creating a replacement to prevent zombie connections.
function destroySocket(s: Socket | null) {
  if (!s) return;
  s.removeAllListeners();
  s.disconnect();
}

export const SocketProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const { user } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  // Stable ref for the current token, used when creating/re-creating the socket.
  const tokenRef = useRef<string>(user?.token ?? '');

  // Keep tokenRef in sync with the latest token.
  useEffect(() => {
    tokenRef.current = user?.token ?? '';
  }, [user?.token]);

  const connect = useCallback(() => {
    // Already connected with a live socket — nothing to do.
    if (socketRef.current?.connected) return;

    // Tear down any previous socket (e.g. a failed/stale connecting attempt)
    // before creating a new one, to prevent zombie connections.
    destroySocket(socketRef.current);
    socketRef.current = null;
    setSocket(null);
    setIsConnected(false);

    const socketUrl = getSocketBaseUrl();
    const newSocket = io(socketUrl, {
      // polling FIRST → connects reliably on any network (mobile/NAT/WiFi).
      // Engine.io automatically upgrades to WebSocket when the path is clear.
      // Putting 'websocket' first caused "websocket error" on mobile because
      // the WebSocket upgrade failed before polling could establish the session.
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,  // keep trying — mobile apps lose connectivity often
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.5,
      timeout: 20000,  // 20s for initial connection on slow mobile networks
      auth: { token: tokenRef.current },
    });

    newSocket.on('connect', () => {
      console.log('✅ Socket connected:', newSocket.id);
      setIsConnected(true);
    });

    newSocket.on('disconnect', (reason) => {
      console.log('❌ Socket disconnected:', reason);
      setIsConnected(false);
    });

    newSocket.on('connect_error', (error) => {
      console.log('⚠️ Socket connection error:', error.message);
      setIsConnected(false);
    });

    socketRef.current = newSocket;
    setSocket(newSocket);
  // Recreate the socket when identity or token changes so the handshake always
  // uses the current non-revoked session.
  }, [user?.id, user?.token]);

  const disconnect = useCallback(() => {
    destroySocket(socketRef.current);
    socketRef.current = null;
    setSocket(null);
    setIsConnected(false);
  }, []);

  const emit = useCallback((event: string, ...args: any[]) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit(event, ...args);
    }
  }, []);

  useEffect(() => {
    if (user) {
      connect();
    } else {
      disconnect();
    }

    return () => {
      // Full teardown on unmount or when the user changes.
      destroySocket(socketRef.current);
      socketRef.current = null;
    };
  }, [user?.id, user?.token, connect, disconnect]);

  return (
    <SocketContext.Provider value={{ socket, isConnected, connect, disconnect, emit }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return context;
};
