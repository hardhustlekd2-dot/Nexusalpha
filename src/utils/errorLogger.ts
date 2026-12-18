import { useSyncExternalStore } from 'react';

export type ErrorLogLevel = 'error' | 'warn';
export type ErrorLogSource =
  | 'api'
  | 'runtime'
  | 'promise'
  | 'react'
  | 'console'
  | 'websocket'
  | 'app';

export interface AppErrorLog {
  id: string;
  timestamp: number;
  level: ErrorLogLevel;
  source: ErrorLogSource;
  title: string;
  message: string;
  details?: string;
  count: number;
}

export interface LogAppErrorInput {
  level?: ErrorLogLevel;
  source?: ErrorLogSource;
  title: string;
  message: string;
  details?: string;
}

const MAX_LOGS = 200;
let logs: AppErrorLog[] = [];
const listeners = new Set<() => void>();
let globalCaptureInitialized = false;
let isHandlingConsole = false;

function emitChange() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function serializeErrorValue(value: unknown): { message: string; details?: string } {
  if (value instanceof Error) {
    return {
      message: value.message || value.name || 'Unknown Error',
      details: value.stack || undefined,
    };
  }
  if (typeof value === 'string') {
    return { message: value };
  }
  if (value && typeof value === 'object') {
    const anyVal = value as Record<string, unknown>;
    const msg =
      typeof anyVal.message === 'string'
        ? anyVal.message
        : typeof anyVal.error === 'string'
        ? anyVal.error
        : undefined;
    try {
      const json = JSON.stringify(value, null, 2);
      return {
        message: msg || json.slice(0, 200),
        details: json,
      };
    } catch {
      return { message: msg || String(value) };
    }
  }
  return { message: String(value ?? 'Unknown error') };
}

export function logAppError(input: LogAppErrorInput) {
  const level: ErrorLogLevel = input.level || 'error';
  const source: ErrorLogSource = input.source || 'app';
  const title = (input.title || 'Application Error').trim();
  const message = (input.message || 'An unexpected error occurred.').trim();
  const details = input.details?.trim() || undefined;
  const now = Date.now();

  // Coalesce consecutive or duplicate errors with identical signature to keep log console readable
  const latest = logs[0];
  if (
    latest &&
    latest.level === level &&
    latest.source === source &&
    latest.title === title &&
    latest.message === message
  ) {
    const updated: AppErrorLog = {
      ...latest,
      timestamp: now,
      details: details || latest.details,
      count: latest.count + 1,
    };
    logs = [updated, ...logs.slice(1)];
    emitChange();
    return;
  }

  const entry: AppErrorLog = {
    id: `err_${now}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    level,
    source,
    title,
    message,
    details,
    count: 1,
  };

  logs = [entry, ...logs].slice(0, MAX_LOGS);
  emitChange();
}

export function clearErrorLogs() {
  if (logs.length === 0) return;
  logs = [];
  emitChange();
}

export function getErrorLogsSnapshot(): AppErrorLog[] {
  return logs;
}

export function subscribeErrorLogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useErrorLogs(): AppErrorLog[] {
  return useSyncExternalStore(subscribeErrorLogs, getErrorLogsSnapshot, getErrorLogsSnapshot);
}

export function formatErrorLogEntry(entry: AppErrorLog): string {
  const iso = new Date(entry.timestamp).toISOString();
  const countTag = entry.count > 1 ? ` (x${entry.count})` : '';
  const lines = [
    `[${iso}] [${entry.level.toUpperCase()}] [${entry.source.toUpperCase()}] ${entry.title}${countTag}`,
    `Message: ${entry.message}`,
  ];
  if (entry.details) {
    lines.push(`Details:\n${entry.details}`);
  }
  return lines.join('\n');
}

export function formatAllErrorLogs(entries: AppErrorLog[]): string {
  const header = [
    `=== NEXUS ERROR LOG REPORT ===`,
    `Exported: ${new Date().toISOString()}`,
    `URL: ${typeof window !== 'undefined' ? window.location.href : 'N/A'}`,
    `UserAgent: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'N/A'}`,
    `Total Entries: ${entries.length}`,
    `==============================`,
  ].join('\n');

  if (entries.length === 0) {
    return `${header}\n\nNo errors logged.`;
  }

  return `${header}\n\n${entries.map(formatErrorLogEntry).join('\n\n----------------------------------------\n\n')}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted iframe contexts
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function initGlobalErrorCapture() {
  if (globalCaptureInitialized || typeof window === 'undefined') return;
  globalCaptureInitialized = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const serialized = serializeErrorValue(event.error || event.message);
    const location = event.filename
      ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
      : undefined;
    const details = [location ? `Location: ${location}` : '', serialized.details || '']
      .filter(Boolean)
      .join('\n');

    logAppError({
      level: 'error',
      source: 'runtime',
      title: 'Uncaught Runtime Error',
      message: serialized.message || event.message || 'Unhandled script error',
      details: details || undefined,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const serialized = serializeErrorValue(event.reason);
    logAppError({
      level: 'error',
      source: 'promise',
      title: 'Unhandled Promise Rejection',
      message: serialized.message,
      details: serialized.details,
    });
  });

  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);

  console.error = (...args: unknown[]) => {
    origError(...args);
    if (isHandlingConsole) return;
    isHandlingConsole = true;
    try {
      const formattedParts = args.map((a) => serializeErrorValue(a));
      const message = formattedParts.map((p) => p.message).filter(Boolean).join(' ') || 'Console error';
      const details = formattedParts.map((p) => p.details).filter(Boolean).join('\n');
      logAppError({
        level: 'error',
        source: 'console',
        title: 'Console Error',
        message,
        details: details || undefined,
      });
    } finally {
      isHandlingConsole = false;
    }
  };

  console.warn = (...args: unknown[]) => {
    origWarn(...args);
    if (isHandlingConsole) return;
    isHandlingConsole = true;
    try {
      const formattedParts = args.map((a) => serializeErrorValue(a));
      const message = formattedParts.map((p) => p.message).filter(Boolean).join(' ') || 'Console warning';
      const details = formattedParts.map((p) => p.details).filter(Boolean).join('\n');
      logAppError({
        level: 'warn',
        source: 'console',
        title: 'Console Warning',
        message,
        details: details || undefined,
      });
    } finally {
      isHandlingConsole = false;
    }
  };
}
