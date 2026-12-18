import React, { useState, useEffect, useCallback } from 'react';
import { UserAccount, DbHealth, UserSession } from '../types';
import { api } from '../services/api';
import { normalizeAccountIdentifier } from '../utils/authIdentifier';
import {
  X,
  User,
  Database,
  CheckCircle2,
  AlertCircle,
  LogIn,
  UserPlus,
  RefreshCw,
  LogOut,
  ShieldCheck,
  Zap,
  Key,
  Laptop,
  Smartphone,
  Trash2,
  Shield
} from 'lucide-react';

interface UserAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  onUserChanged: (user: UserAccount) => void;
  dbHealth: DbHealth | null;
  onRefreshHealth: () => void;
  onLogout?: () => Promise<void> | void;
}

export const UserAuthModal: React.FC<UserAuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUserChanged,
  dbHealth,
  onRefreshHealth,
  onLogout,
}) => {
  const [mode, setMode] = useState<'profile' | 'login' | 'register' | 'sessions'>('profile');
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    if (!currentUser?.username) {
      setSessions([]);
      return;
    }
    try {
      const res = await api.getSessions();
      setSessions(res.sessions);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load active device sessions.');
    }
  }, [currentUser?.username]);

  // Load sessions and DB health only when modal opens while authenticated
  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      if (currentUser?.username) {
        loadSessions();
      }
      onRefreshHealth();
    }
  }, [isOpen, currentUser?.username, loadSessions, onRefreshHealth]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanId = normalizeAccountIdentifier(username);
    if (!cleanId) {
      setErrorMsg('Please enter a valid username, email, or phone identifier.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.login(cleanId, password);
      onUserChanged(res.user);
      setSuccessMsg(`Welcome back, ${res.user.displayName}!`);
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 900);
    } catch (err: any) {
      setErrorMsg(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanId = normalizeAccountIdentifier(username);
    if (!cleanId) {
      setErrorMsg('Please enter a valid username or identifier.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.register(cleanId, password, displayName.trim() || undefined);
      onUserChanged(res.user);
      setSuccessMsg('Account created with 10 USDT testnet Futures & Spot funds!');
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 1000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSuccessMsg('Session revoked successfully');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to revoke session');
    }
  };

  const handleRevokeAllOthers = async () => {
    try {
      await api.revokeOtherSessions();
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      setSuccessMsg('Logged out from all other devices');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to revoke other sessions');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-hidden select-none font-sans animate-fade-in">
      <div className="relative w-full max-w-lg max-h-[90vh] flex flex-col bg-[#14171f] border border-[#232733] rounded-xl overflow-hidden text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#232733] bg-[#0c0d10]/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-[#00c076]">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-wide">MongoDB Account & Database</h2>
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span>Multi-User MongoDB Persistence</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    dbHealth?.status === 'connected'
                      ? 'text-[#00c076] font-medium'
                      : dbHealth?.status === 'error'
                      ? 'text-rose-400 font-medium'
                      : 'text-amber-400'
                  }
                >
                  {dbHealth?.status === 'connected'
                    ? 'Online'
                    : dbHealth?.status === 'error'
                    ? 'Offline'
                    : 'Checking'}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Database Health Card */}
        <div className="mx-6 mt-4 p-3 bg-[#0d1117] border border-white/10 rounded-lg shrink-0">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  dbHealth?.status === 'connected'
                    ? 'bg-[#00c076]'
                    : dbHealth?.status === 'error'
                    ? 'bg-rose-500'
                    : 'bg-amber-400'
                }`}
              />
              <span className="font-semibold text-zinc-200 shrink-0">
                {dbHealth?.status === 'error'
                  ? 'MongoDB Unavailable'
                  : dbHealth?.mode === 'mongodb_railway'
                  ? 'MongoDB Railway Internal'
                  : 'MongoDB Connected'}
              </span>
              <span className="text-zinc-500 font-sans text-[11px] truncate max-w-[140px] sm:max-w-[200px]">
                {dbHealth?.url}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {dbHealth?.latencyMs !== undefined && dbHealth?.status === 'connected' && (
                <span className="font-sans text-zinc-400 tabular-nums text-[11px]">
                  {dbHealth.latencyMs}ms
                </span>
              )}
              <button
                onClick={onRefreshHealth}
                title="Ping database"
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {dbHealth?.status === 'error' && dbHealth?.error && (
            <p className="mt-2 pt-2 border-t border-white/10 text-[11px] text-rose-400 break-words">
              {dbHealth.error}
            </p>
          )}
          {dbHealth?.metrics && (
            <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-white/10 text-center text-[11px]">
              <div>
                <span className="text-zinc-500 block">Traders</span>
                <span className="font-bold font-sans tabular-nums text-zinc-200">{dbHealth.metrics.users}</span>
              </div>
              <div>
                <span className="text-zinc-500 block">Active Positions</span>
                <span className="font-bold font-sans tabular-nums text-emerald-400">{dbHealth.metrics.activePositions}</span>
              </div>
              <div>
                <span className="text-zinc-500 block">Pending Orders</span>
                <span className="font-bold font-sans tabular-nums text-amber-400">{dbHealth.metrics.activeOrders}</span>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex px-6 pt-4 border-b border-white/10 gap-4 shrink-0 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setMode('profile')}
            className={`pb-2.5 text-xs font-semibold transition-colors rounded-none bg-transparent border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              mode === 'profile'
                ? 'border-[#00c076] text-[#00c076]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            Active Profile
          </button>
          <button
            onClick={() => setMode('login')}
            className={`pb-2.5 text-xs font-semibold transition-colors rounded-none bg-transparent border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              mode === 'login'
                ? 'border-[#00c076] text-[#00c076]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In
          </button>
          <button
            onClick={() => setMode('register')}
            className={`pb-2.5 text-xs font-semibold transition-colors rounded-none bg-transparent border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              mode === 'register'
                ? 'border-[#00c076] text-[#00c076]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            New Account
          </button>
          <button
            onClick={() => {
              setMode('sessions');
              loadSessions();
            }}
            className={`pb-2.5 text-xs font-semibold transition-colors rounded-none bg-transparent border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              mode === 'sessions'
                ? 'border-[#00c076] text-[#00c076]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            Sessions
            {sessions.length > 0 && (
              <span className="px-1.5 py-0.2 bg-emerald-500/20 text-[#00c076] text-[10px] rounded-full font-sans">
                {sessions.length}
              </span>
            )}
          </button>
        </div>

        {/* Feedback Alerts */}
        {errorMsg && (
          <div className="mx-6 mt-3 p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-center gap-2 text-xs text-rose-400 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="mx-6 mt-3 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-center gap-2 text-xs text-emerald-400 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Tab Content Body */}
        <div className="p-6 flex-1 overflow-y-auto min-h-0">
          {mode === 'profile' && (
            <div className="space-y-4">
              {currentUser && currentUser.username ? (
                <div className="p-4 bg-[#0c0d10] border border-[#232733] rounded-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-[#00c076] font-bold flex items-center justify-center text-sm border border-emerald-500/30">
                        {(currentUser.displayName || currentUser.username).substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="font-bold text-white text-sm">{currentUser.displayName || currentUser.username}</h3>
                        <p className="text-xs text-zinc-400 font-sans">@{currentUser.username} · ID: {currentUser.id}</p>
                      </div>
                    </div>
                    <span className="text-[10px] uppercase font-sans px-2 py-0.5 bg-emerald-500/10 text-[#00c076] border border-emerald-500/20 rounded">
                      Testnet Active
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-400">No active profile authenticated.</p>
              )}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-3 py-2 bg-[#0c0d10] border border-[#232733] rounded-lg text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00c076] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter account password"
                  className="w-full px-3 py-2 bg-[#0c0d10] border border-[#232733] rounded-lg text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00c076] transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#00c076] hover:bg-[#00b06b] text-black font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                Sign In to MongoDB Account
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. crypto_whale"
                  className="w-full px-3 py-2 bg-[#0c0d10] border border-[#232733] rounded-lg text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00c076] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Michael Saylor"
                  className="w-full px-3 py-2 bg-[#0c0d10] border border-[#232733] rounded-lg text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00c076] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                  className="w-full px-3 py-2 bg-[#0c0d10] border border-[#232733] rounded-lg text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#00c076] transition-colors"
                />
              </div>
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-[11px] text-zinc-300 flex items-start gap-2">
                <Zap className="w-4 h-4 text-[#00c076] shrink-0 mt-0.5" />
                <span>
                  New profiles are automatically initialized in MongoDB with <strong className="text-white">10 USDT</strong> testnet Futures &amp; Spot balances plus BTC, ETH &amp; SOL starter allocations.
                </span>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#00c076] hover:bg-[#00b06b] text-black font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                Create Account & Seed Balances
              </button>
            </form>
          )}

          {mode === 'sessions' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#00c076]" />
                    Device Sessions & Security
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Active authenticated sessions on your account.
                  </p>
                </div>
                {sessions.filter((s) => !s.isCurrent).length > 0 && (
                  <button
                    onClick={handleRevokeAllOthers}
                    className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-[11px] font-semibold rounded-md transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Revoke Other Devices
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className={`p-3 rounded-lg border flex items-center justify-between text-xs transition-colors ${
                      sess.isCurrent
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-[#0c0d10] border-[#232733]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${sess.isCurrent ? 'bg-[#00c076]/20 text-[#00c076]' : 'bg-zinc-800 text-zinc-400'}`}>
                        {sess.deviceType === 'mobile' ? <Smartphone className="w-4 h-4" /> : <Laptop className="w-4 h-4" />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">
                            {sess.browser} on {sess.os}
                          </span>
                          {sess.isCurrent && (
                            <span className="px-1.5 py-0.5 bg-[#00c076]/20 text-[#00c076] text-[10px] font-bold rounded uppercase">
                              Current Device
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400 font-sans mt-0.5">
                          <span>IP: {sess.ipAddress}</span>
                          <span>·</span>
                          <span>Last active: {sess.isCurrent ? 'Active now' : new Date(sess.lastActiveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>
                    </div>

                    {!sess.isCurrent && (
                      <button
                        onClick={() => handleRevokeSession(sess.id)}
                        className="px-2 py-1 bg-zinc-800 hover:bg-rose-500/20 hover:text-rose-400 border border-zinc-700 hover:border-rose-500/40 text-zinc-300 text-[11px] rounded transition-colors cursor-pointer"
                        title="Revoke session"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}

                {sessions.length === 0 && (
                  <div className="p-4 text-center text-xs text-zinc-500 bg-[#0c0d10] rounded-lg border border-[#232733]">
                    No active sessions found.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-[#0c0d10] border-t border-[#232733] flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#00c076]" />
            Encrypted Session Token
          </span>
          <button
            onClick={async () => {
              onClose();
              if (onLogout) {
                await onLogout();
              } else {
                await api.logout();
              }
            }}
            className="hover:text-rose-400 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
