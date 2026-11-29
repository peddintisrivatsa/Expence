import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2 text-xs font-medium text-amber-950 shadow-lg backdrop-blur-xl lg:bottom-6 dark:border-amber-500/30 dark:bg-amber-950/85 dark:text-amber-200"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>You are offline. Reconnect to sync changes.</span>
    </div>
  );
};
