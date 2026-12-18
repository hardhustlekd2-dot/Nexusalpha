import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { NotificationItem } from '../types';
import { CheckCircle2, AlertTriangle, Info, XCircle, X, ArrowUpRight } from 'lucide-react';

interface NotificationToastProps {
  notifications: NotificationItem[];
  onDismiss: (id: string) => void;
  onSelectNotification?: (notif: NotificationItem) => void;
}

interface ToastItemProps {
  notif: NotificationItem;
  onDismiss: (id: string) => void;
  onSelectNotification?: (notif: NotificationItem) => void;
}

const ToastItem: React.FC<ToastItemProps> = ({ notif, onDismiss, onSelectNotification }) => {
  const [isHovered, setIsHovered] = useState(false);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const autoHideMs =
    notif.durationMs ??
    (notif.category === 'liquidation' ? (notif.type === 'error' ? 10000 : 8000) : 3500);

  // Guaranteed auto-hide timer (extended for warning/critical alerts), paused on hover
  useEffect(() => {
    if (isHovered) return;

    const timer = setTimeout(() => {
      onDismissRef.current(notif.id);
    }, autoHideMs);

    return () => clearTimeout(timer);
  }, [notif.id, isHovered, autoHideMs]);

  const isSuccess = notif.type === 'success';
  const isWarning = notif.type === 'warning';
  const isError = notif.type === 'error';
  const isClickable = Boolean(notif.link && onSelectNotification);

  const handleToastClick = () => {
    if (!isClickable || !onSelectNotification) return;
    onSelectNotification(notif);
    onDismissRef.current(notif.id);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={isClickable ? handleToastClick : undefined}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={
        isClickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleToastClick();
              }
            }
          : undefined
      }
      className={`pointer-events-auto relative overflow-hidden p-3 sm:p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs select-none transition-colors ${
        isClickable ? 'cursor-pointer' : ''
      } ${
        isSuccess
          ? 'bg-[#0a120c] border-emerald-500/45 text-emerald-300'
          : isWarning
          ? 'bg-[#140e06] border-amber-500/50 text-amber-300'
          : isError
          ? 'bg-[#140708] border-[#f6465d]/60 text-rose-300'
          : 'bg-[#120e08] border-amber-500/35 text-amber-200'
      }`}
    >
      <div className="flex items-start gap-2.5 flex-1 min-w-0">
        <div className="shrink-0 mt-0.5">
          {isSuccess && <CheckCircle2 className="w-4 h-4 text-[#00c076]" />}
          {isWarning && <AlertTriangle className="w-4 h-4 text-amber-400" />}
          {isError && <XCircle className="w-4 h-4 text-[#f6465d]" />}
          {!isSuccess && !isWarning && !isError && <Info className="w-4 h-4 text-amber-400" />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="mb-0.5 flex items-center justify-between gap-2">
            <span className="font-bold text-xs text-white tracking-wide block truncate">
              {notif.title}
            </span>
          </div>
          <p className="text-[11px] text-zinc-300 leading-snug break-words">
            {notif.message}
          </p>
          {isClickable && notif.link && (
            <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#00c076]">
              <span>Jump to {notif.link}</span>
              <ArrowUpRight className="w-3 h-3" />
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss(notif.id);
        }}
        className="text-zinc-400 hover:text-white hover:bg-white/10 p-1 rounded-lg transition-colors cursor-pointer shrink-0"
        title="Dismiss"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      {/* Auto-hide Countdown Progress Bar */}
      <motion.div
        initial={{ scaleX: 1 }}
        animate={{ scaleX: isHovered ? 1 : 0 }}
        transition={{ duration: isHovered ? 0 : autoHideMs / 1000, ease: 'linear' }}
        style={{ originX: 0 }}
        className={`absolute bottom-0 left-0 right-0 h-0.5 ${
          isSuccess
            ? 'bg-[#00c076]'
            : isWarning
            ? 'bg-amber-400'
            : isError
            ? 'bg-[#f6465d]'
            : 'bg-amber-400'
        }`}
      />
    </motion.div>
  );
};

export const NotificationToast: React.FC<NotificationToastProps> = ({
  notifications,
  onDismiss,
  onSelectNotification,
}) => {
  return (
    <div className="fixed top-16 right-3 sm:right-6 z-[100] flex flex-col gap-2.5 max-w-[360px] w-[calc(100vw-1.5rem)] sm:w-80 select-none pointer-events-none">
      <AnimatePresence mode="popLayout">
        {notifications.map((notif) => (
          <ToastItem
            key={notif.id}
            notif={notif}
            onDismiss={onDismiss}
            onSelectNotification={onSelectNotification}
          />
        ))}
      </AnimatePresence>
    </div>
  );
};
