import React, { useMemo, useState } from 'react';
import {
  Terminal,
  X,
  Copy,
  Check,
  Trash2,
  Search,
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  useErrorLogs,
  clearErrorLogs,
  formatAllErrorLogs,
  formatErrorLogEntry,
  copyTextToClipboard,
  AppErrorLog,
} from '../utils/errorLogger';
import { soundFx } from '../utils/audio';

interface LogConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SOURCE_LABELS: Record<AppErrorLog['source'], string> = {
  api: 'API',
  runtime: 'RUNTIME',
  promise: 'PROMISE',
  react: 'REACT',
  console: 'CONSOLE',
  websocket: 'WS',
  app: 'APP',
};

export const LogConsoleModal: React.FC<LogConsoleModalProps> = ({ isOpen, onClose }) => {
  const logs = useErrorLogs();
  const [levelFilter, setLevelFilter] = useState<'all' | 'error' | 'warn'>('all');
  const [search, setSearch] = useState('');
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const errorCount = useMemo(
    () => logs.filter((l) => l.level === 'error').length,
    [logs]
  );
  const warnCount = useMemo(
    () => logs.filter((l) => l.level === 'warn').length,
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        (entry.details ? entry.details.toLowerCase().includes(q) : false)
      );
    });
  }, [logs, levelFilter, search]);

  if (!isOpen) return null;

  const handleCopyAll = async () => {
    soundFx.playClick();
    const ok = await copyTextToClipboard(formatAllErrorLogs(filteredLogs));
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    }
  };

  const handleCopySingle = async (entry: AppErrorLog) => {
    soundFx.playClick();
    const ok = await copyTextToClipboard(formatErrorLogEntry(entry));
    if (ok) {
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((cur) => (cur === entry.id ? null : cur)), 1800);
    }
  };

  const toggleDetails = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className="fixed inset-0 z-[1050] bg-black/75 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85dvh] rounded-2xl bg-[#181a20] border border-white/10 flex flex-col overflow-hidden text-zinc-100 font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0 bg-[#121519]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
              <Terminal className="w-4 h-4 text-[#00c076]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white truncate">Error Log Console</h2>
                {errorCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#f6465d]/15 border border-[#f6465d]/30 text-[#f6465d] text-[10px] font-bold tabular-nums">
                    {errorCount} {errorCount === 1 ? 'error' : 'errors'}
                  </span>
                )}
                {warnCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-bold tabular-nums">
                    {warnCount} warn
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                Captures runtime, promise, API, WebSocket, console, and React errors
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyAll}
              disabled={filteredLogs.length === 0}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                copiedAll
                  ? 'bg-[#00c076]/15 border-[#00c076]/40 text-[#00c076]'
                  : 'bg-[#161b22] border-white/10 text-zinc-200 hover:text-white hover:border-[#00c076]/40'
              }`}
              title="Copy all filtered logs to clipboard"
            >
              {copiedAll ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#00c076]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">Copy All</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                clearErrorLogs();
              }}
              disabled={logs.length === 0}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[#161b22] border border-white/10 text-zinc-300 hover:text-[#f6465d] hover:border-[#f6465d]/30 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Clear all logs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Close Console"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="px-4 py-2.5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 bg-[#14171c]">
          <div className="flex items-center gap-1.5">
            {(['all', 'error', 'warn'] as const).map((lvl) => {
              const count =
                lvl === 'all' ? logs.length : lvl === 'error' ? errorCount : warnCount;
              const isActive = levelFilter === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    setLevelFilter(lvl);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-[#00c076]/15 text-[#00c076] border border-[#00c076]/35'
                      : 'bg-[#161b22] text-zinc-400 border border-white/10 hover:text-zinc-200'
                  }`}
                >
                  {lvl === 'all' ? 'All' : lvl === 'error' ? 'Errors' : 'Warnings'} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter logs, endpoints, messages..."
              className="w-full h-8 pl-8 pr-7 bg-[#161b22] border border-white/10 focus:border-[#00c076] rounded-lg text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Log Entries List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-[#0b0e11]">
          {filteredLogs.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center px-4">
              <div className="w-11 h-11 rounded-2xl bg-[#181a20] border border-white/10 flex items-center justify-center mb-3">
                <Terminal className="w-5 h-5 text-zinc-400" />
              </div>
              <div className="text-xs font-bold text-zinc-200">
                {logs.length === 0
                  ? 'No application errors captured yet'
                  : 'No logs match the current filter'}
              </div>
              <p className="text-[11px] text-zinc-500 mt-1 max-w-sm">
                {logs.length === 0
                  ? 'Runtime exceptions, failed API requests, unhandled promises, WebSocket drops, and React errors appear here automatically.'
                  : 'Clear the search query or switch severity filters to inspect other captured entries.'}
              </p>
            </div>
          ) : (
            filteredLogs.map((entry) => {
              const isError = entry.level === 'error';
              const isExpanded = !!expandedIds[entry.id];
              const isSingleCopied = copiedId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="rounded-xl bg-[#121519] border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      {isError ? (
                        <AlertCircle className="w-4 h-4 text-[#f6465d] shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                              isError
                                ? 'bg-[#f6465d]/15 border-[#f6465d]/30 text-[#f6465d]'
                                : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                            }`}
                          >
                            {entry.level}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-white/5 border border-white/10 text-zinc-300">
                            {SOURCE_LABELS[entry.source] || entry.source}
                          </span>
                          <span className="text-xs font-bold text-white break-words">
                            {entry.title}
                          </span>
                          {entry.count > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 text-[9px] font-bold tabular-nums">
                              x{entry.count}
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-zinc-500 tabular-nums ml-auto">
                            {new Date(entry.timestamp).toLocaleTimeString()}
                          </span>
                        </div>

                        <div className="text-[11px] text-zinc-300 font-mono break-words whitespace-pre-wrap leading-relaxed">
                          {entry.message}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {entry.details && (
                        <button
                          type="button"
                          onClick={() => toggleDetails(entry.id)}
                          className="p-1.5 rounded-lg bg-[#161b22] border border-white/10 text-zinc-400 hover:text-white cursor-pointer"
                          title={isExpanded ? 'Hide stack/details' : 'Show stack/details'}
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopySingle(entry)}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isSingleCopied
                            ? 'bg-[#00c076]/15 border-[#00c076]/40 text-[#00c076]'
                            : 'bg-[#161b22] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                        title="Copy this log entry"
                      >
                        {isSingleCopied ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {entry.details && isExpanded && (
                    <pre className="p-2.5 rounded-lg bg-[#0b0e11] border border-white/10 text-[10px] text-zinc-400 font-mono overflow-x-auto whitespace-pre-wrap break-words max-h-48">
                      {entry.details}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
