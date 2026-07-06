import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SharedDataProvider } from "./SharedDataProvider";
import { AuthProvider } from "./AuthProvider";
import { WorkProvider } from "./WorkProvider";
import { GpsProvider } from "./GpsProvider";
import { SocketProvider } from "./SocketProvider";
import { NotificationProvider } from "./NotificationProvider";

const queryClient = new QueryClient();

/**
 * Composes all app-level context providers in dependency order:
 *   QueryClient → SharedData → Auth → Work/Gps/Socket → Notification
 *
 * NotificationProvider must be innermost because it consumes Auth, SharedData, and Socket.
 */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SharedDataProvider>
        <AuthProvider>
          <WorkProvider>
            <GpsProvider>
              <SocketProvider>
                <NotificationProvider>
                  {children}
                </NotificationProvider>
              </SocketProvider>
            </GpsProvider>
          </WorkProvider>
        </AuthProvider>
      </SharedDataProvider>
    </QueryClientProvider>
  );
}
