import React from 'react';
import { AlertCircle, Terminal, RefreshCw, Copy, Check } from 'lucide-react';
import {
  logAppError,
  getErrorLogsSnapshot,
  formatAllErrorLogs,
  copyTextToClipboard,
} from '../utils/errorLogger';
import { LogConsoleModal } from './LogConsoleModal';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isConsoleOpen: boolean;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  declare readonly props: Readonly<{ children: React.ReactNode }>;
  declare setState: (
    state:
      | Partial<ErrorBoundaryState>
      | ((prevState: Readonly<ErrorBoundaryState>) => Partial<ErrorBoundaryState> | null)
  ) => void;

  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    isConsoleOpen: false,
    copied: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logAppError({
      level: 'error',
      source: 'react',
      title: 'React Render Error',
      message: error?.message || 'Component crashed during render',
      details: [error?.stack || '', info?.componentStack || ''].filter(Boolean).join('\n\n'),
    });
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#0b0e11] text-zinc-100 flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md rounded-2xl bg-[#181a20] border border-white/10 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#f6465d]/15 border border-[#f6465d]/30 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5 text-[#f6465d]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white">Application Error Detected</h2>
              <p className="text-xs text-zinc-400 mt-1 break-words">
                {this.state.errorMessage}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => this.setState({ isConsoleOpen: true })}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161b22] border border-white/10 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5 text-[#00c076]" />
              <span>Open Log Console</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const ok = await copyTextToClipboard(
                  formatAllErrorLogs(getErrorLogsSnapshot())
                );
                if (ok) {
                  this.setState({ copied: true });
                  setTimeout(() => this.setState({ copied: false }), 2000);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161b22] border border-white/10 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
            >
              {this.state.copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#00c076]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Logs</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#00c076] text-black text-xs font-bold hover:bg-[#00d080] cursor-pointer ml-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>

        <LogConsoleModal
          isOpen={this.state.isConsoleOpen}
          onClose={() => this.setState({ isConsoleOpen: false })}
        />
      </div>
    );
  }
}
