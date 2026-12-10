import React from 'react';
import { Bell, Check, ExternalLink } from 'lucide-react';
import {
  formatTimestamp,
  type NavSection,
  type NotificationRecord,
} from '../types/findora.ts';
import { markNotificationRead } from '../services/firestoreService.ts';

interface NotificationsViewProps {
  notifications: NotificationRecord[];
  onRefresh: () => Promise<void>;
  onNavigate: (tab: NavSection) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onRefresh,
  onNavigate,
}) => {
  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    await onRefresh();
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold text-white">Notification Center</h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Event-based in-app alerts for potential matches, ownership claims, human verification decisions, and recovery updates ({unreadCount} unread).
        </p>
      </div>

      {notifications.length === 0 ? (
        <div className="findora-panel rounded-xl p-10 text-center space-y-2">
          <Bell className="w-7 h-7 text-slate-500 mx-auto" />
          <p className="text-sm font-medium text-slate-200">No notifications yet</p>
          <p className="text-xs text-slate-500">
            Real workflow events such as new potential matches, claim submissions, and recovery schedules will appear here.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {notifications.map((item) => (
            <li
              key={item.id}
              className={`findora-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                item.isRead ? 'opacity-75' : 'border-cyan-500/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono-tabular">
                  <span className={item.isRead ? 'text-slate-500' : 'text-cyan-400 font-semibold'}>
                    {item.isRead ? 'Read' : 'Unread'}
                  </span>
                  <span>·</span>
                  <span className="capitalize">{item.eventType.replace(/_/g, ' ')}</span>
                  <span>·</span>
                  <span>{formatTimestamp(item.createdAt)}</span>
                  {item.isDemo && (
                    <>
                      <span>·</span>
                      <span className="text-amber-300">Demo</span>
                    </>
                  )}
                </div>
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{item.message}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {item.relatedTab && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.relatedTab as NavSection)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-cyan-300 hover:border-cyan-400/60"
                  >
                    Open
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
                {!item.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(item.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Mark Read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
