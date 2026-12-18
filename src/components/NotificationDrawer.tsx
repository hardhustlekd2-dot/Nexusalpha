import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { NotificationItem, NotificationCategory } from '../types';
import { soundFx } from '../utils/audio';
import {
  Bell,
  X,
  CheckCheck,
  Trash2,
  TrendingUp,
  ArrowRightLeft,
  ShieldCheck,
  Info,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ExternalLink,
  Filter
} from 'lucide-react';

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onClearAll: () => void;
  onDeleteNotification: (id: string) => void;
  onSelectPairLink?: (symbol: string) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAllRead,
  onMarkRead,
  onClearAll,
  onDeleteNotification,
  onSelectPairLink,
}) => {
  const [activeTab, setActiveTab] = useState<NotificationCategory | 'all'>('all');

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === 'all') return true;
    const cat = n.category || 'system';
    if (activeTab === 'trade') return cat === 'trade' || cat === 'order' || cat === 'liquidation';
    return cat === activeTab;
  });

  const getCategoryIcon = (category: NotificationCategory = 'system', type: string) => {
    switch (category) {
      case 'trade':
      case 'order':
        return <TrendingUp className="w-4 h-4 text-[#00c076]" />;
      case 'liquidation':
        return <AlertCircle className="w-4 h-4 text-[#f6465d]" />;
      case 'alert':
        return <Bell className="w-4 h-4 text-amber-400" />;
      case 'transfer':
        return <ArrowRightLeft className="w-4 h-4 text-[#00c076]" />;
      case 'system':
      default:
        if (type === 'error') return <AlertCircle className="w-4 h-4 text-[#f6465d]" />;
        if (type === 'warning') return <AlertTriangle className="w-4 h-4 text-amber-400" />;
        if (type === 'success') return <CheckCircle2 className="w-4 h-4 text-[#00c076]" />;
        return <ShieldCheck className="w-4 h-4 text-[#00c076]" />;
    }
  };

  const getTypeBadgeStyle = (type: string) => {
    switch (type) {
      case 'success':
        return 'bg-[#00c076]/15 text-[#00c076] border-[#00c076]/30';
      case 'error':
        return 'bg-[#f6465d]/15 text-[#f6465d] border-[#f6465d]/30';
      case 'warning':
        return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
      case 'info':
      default:
        return 'bg-[#00c076]/12 text-[#00c076] border-[#00c076]/25';
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100000] flex justify-end overflow-hidden font-sans select-none">
          {/* Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
          />

          {/* Slide-out Drawer Panel (Dual Theme Compliant) */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md h-full bg-[#0d1117] text-zinc-100 border-l border-white/10 flex flex-col z-10"
          >
            {/* Header Bar */}
            <div className="p-4 border-b border-white/10 bg-[#181a20] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#00c076]/15 text-[#00c076] border border-[#00c076]/30 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold tracking-tight text-white flex items-center gap-2">
                    <span>Notification Center</span>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.2 rounded-full bg-[#00c076] text-black text-[10px] font-black tabular-nums">
                        {unreadCount} New
                      </span>
                    )}
                  </h2>
                  <p className="text-[11px] text-zinc-400 font-medium">
                    Live trade executions & account alerts
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  soundFx.playClick();
                  onClose();
                }}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close notifications"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Action Buttons Bar */}
            <div className="px-4 py-2 bg-[#161b22] border-b border-white/5 flex items-center justify-between text-xs shrink-0">
              <button
                onClick={() => {
                  soundFx.playClick();
                  onMarkAllRead();
                }}
                disabled={unreadCount === 0}
                className="flex items-center gap-1.5 text-zinc-300 hover:text-[#00c076] disabled:opacity-40 disabled:cursor-not-allowed font-semibold transition-colors cursor-pointer text-[11px]"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Read</span>
              </button>

              <button
                onClick={() => {
                  soundFx.playClick();
                  onClearAll();
                }}
                disabled={notifications.length === 0}
                className="flex items-center gap-1.5 text-rose-400 hover:text-rose-300 disabled:opacity-40 disabled:cursor-not-allowed font-semibold transition-colors cursor-pointer text-[11px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            </div>

            {/* Category Filter Tabs */}
            <div className="px-3 py-2 border-b border-white/10 bg-[#0d1117] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'trade', label: 'Trades' },
                  { id: 'alert', label: 'Alerts' },
                  { id: 'transfer', label: 'Transfers' },
                  { id: 'system', label: 'System' },
                ] as const
              ).map((tab) => {
                const count = tab.id === 'all'
                  ? notifications.length
                  : tab.id === 'trade'
                  ? notifications.filter((n) => ['trade', 'order', 'liquidation'].includes(n.category || 'system')).length
                  : notifications.filter((n) => (n.category || 'system') === tab.id).length;

                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      soundFx.playClick();
                      setActiveTab(tab.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                      activeTab === tab.id
                        ? 'bg-[#00c076] text-black font-extrabold'
                        : 'bg-white/5 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`text-[10px] px-1 py-0.1 rounded ${activeTab === tab.id ? 'bg-black/20 text-black' : 'bg-white/10 text-zinc-400'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Notifications List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
              {filteredNotifications.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center p-6 text-zinc-500 space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-400">
                    <Filter className="w-6 h-6 opacity-60" />
                  </div>
                  <p className="text-xs font-semibold">No notifications found</p>
                  <p className="text-[11px] max-w-xs text-zinc-400">
                    {activeTab === 'all'
                      ? 'Trade executions, price triggers, and system events will appear here.'
                      : `No ${activeTab} notifications recorded.`}
                  </p>
                </div>
              ) : (
                filteredNotifications.map((notif) => {
                  return (
                    <div
                      key={notif.id}
                      onClick={() => onMarkRead(notif.id)}
                      className={`p-3 rounded-2xl border transition-colors relative group cursor-pointer ${
                        !notif.isRead
                          ? 'bg-[#181a20] border-[#00c076]/40'
                          : 'bg-[#141822] border-white/5 hover:border-white/15'
                      }`}
                    >
                      {/* Unread Indicator Dot */}
                      {!notif.isRead && (
                        <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-[#00c076]" />
                      )}

                      <div className="flex items-start gap-3">
                        {/* Icon */}
                        <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                          {getCategoryIcon(notif.category, notif.type)}
                        </div>

                        {/* Body */}
                        <div className="flex-1 min-w-0 pr-4">
                          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                            <span className="font-bold text-xs text-white truncate">
                              {notif.title}
                            </span>
                            <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded border uppercase tracking-wider font-sans ${getTypeBadgeStyle(notif.type)}`}>
                              {notif.category || 'system'}
                            </span>
                          </div>

                          <p className="text-xs text-zinc-300 leading-relaxed mb-2 font-sans">
                            {notif.message}
                          </p>

                          {/* Footer row */}
                          <div className="flex items-center justify-between text-[10px] text-zinc-400 font-sans">
                            <span className="tabular-nums font-medium">{notif.time}</span>

                            <div className="flex items-center gap-2">
                              {notif.link && onSelectPairLink && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    soundFx.playClick();
                                    onSelectPairLink(notif.link!);
                                    onClose();
                                  }}
                                  className="flex items-center gap-1 text-[#00c076] hover:underline font-bold"
                                >
                                  <span>{notif.link}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  soundFx.playClick();
                                  onDeleteNotification(notif.id);
                                }}
                                className="opacity-0 group-hover:opacity-100 p-1 hover:text-rose-400 text-zinc-400 transition-opacity"
                                title="Delete notification"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
