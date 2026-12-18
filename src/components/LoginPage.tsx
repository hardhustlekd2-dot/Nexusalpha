import React, { useState } from 'react';
import {
  Mail,
  Phone,
  Eye,
  EyeOff,
  ChevronDown,
  Globe,
  ArrowRight,
  X,
  AlertCircle,
  Terminal,
  RefreshCw,
} from 'lucide-react';
import { soundFx } from '../utils/audio';
import { api } from '../services/api';
import { DbHealth, UserAccount } from '../types';
import { normalizeAccountIdentifier, buildDisplayName } from '../utils/authIdentifier';

interface LoginPageProps {
  onLogin: (userInfo: { email: string; name: string; account?: UserAccount }) => void;
  onOpenLogConsole?: () => void;
  errorLogCount?: number;
  dbHealth?: DbHealth | null;
  onRefreshHealth?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onOpenLogConsole,
  errorLogCount = 0,
  dbHealth,
  onRefreshHealth,
}) => {
  // Navigation & Auth Mode
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [inputMethod, setInputMethod] = useState<'email' | 'phone'>('email');

  // Form State (unfilled by default)
  const [email, setEmail] = useState('');
  const [phoneCountry, setPhoneCountry] = useState('+1');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [infoModal, setInfoModal] = useState<'forgot' | 'terms' | 'privacy' | 'support' | null>(null);

  const completeAuth = (account?: UserAccount | null) => {
    if (!account || !account.username) {
      throw new Error('Authentication succeeded without a valid user profile.');
    }
    soundFx.playOrderFilled();
    onLogin({
      email: `${account.username}@nexus.io`,
      name: account.displayName || account.username,
      account,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    soundFx.playClick();
    setIsLoading(true);
    setAuthError(null);

    const rawIdentifier = inputMethod === 'email' ? email : phone;
    const cleanUsername = normalizeAccountIdentifier(rawIdentifier, inputMethod);
    const userPass = password.trim();
    const dispName = buildDisplayName(rawIdentifier, inputMethod, phoneCountry);

    if (!cleanUsername) {
      setAuthError(
        inputMethod === 'email'
          ? 'Please enter a valid email address.'
          : 'Please enter a valid phone number.'
      );
      setIsLoading(false);
      return;
    }

    if (userPass.length < 4) {
      setAuthError('Password must be at least 4 characters.');
      setIsLoading(false);
      return;
    }

    try {
      if (authMode === 'register') {
        const res = await api.register(cleanUsername, userPass, dispName, {
          referralCode: referralCode.trim() || undefined,
          rememberMe,
          inputMethod,
        });
        completeAuth(res?.user);
      } else {
        const res = await api.login(cleanUsername, userPass, { rememberMe });
        completeAuth(res?.user);
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to authenticate with database. Please try again.');
      onRefreshHealth?.();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#0d1117] text-[#f0f3f8] flex flex-col justify-between select-none relative font-sans overflow-x-hidden">
      {/* Top Header Navigation Bar */}
      <header className="w-full h-14 border-b border-white/10 bg-[#0d1117]/90 px-4 sm:px-8 flex items-center justify-between shrink-0 relative z-20">
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#00c076] text-white font-black text-base flex items-center justify-center">
            N
          </div>
          <span className="text-base font-black tracking-widest text-white uppercase leading-none">
            NEXUS
          </span>
        </div>

        {/* Top Right Language / Currency & Log Console */}
        <div className="flex items-center gap-2 text-xs">
          {onOpenLogConsole && (
            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                onOpenLogConsole();
              }}
              className="relative flex items-center gap-1.5 font-medium text-zinc-300 bg-[#181a20] border border-white/10 hover:border-[#00c076]/40 hover:text-white px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition-colors"
              title="Open Error Log Console"
            >
              <Terminal className="w-3.5 h-3.5 text-[#00c076]" />
              <span className="hidden sm:inline">Logs</span>
              {errorLogCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#f6465d] text-white font-black text-[9px] tabular-nums">
                  {errorLogCount > 99 ? '99+' : errorLogCount}
                </span>
              )}
            </button>
          )}
          <div className="flex items-center gap-1.5 font-medium text-zinc-300 bg-[#181a20] border border-white/10 px-2.5 py-1.5 rounded-xl text-xs">
            <Globe className="w-3.5 h-3.5 text-[#00c076]" />
            <span>EN / USD</span>
          </div>
        </div>
      </header>

      {/* Main Centered Auth Form Section */}
      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-8 relative z-10 w-full">
        <div className="w-full max-w-[380px] sm:max-w-[400px]">
          <div className="liquid-card rounded-2xl p-5 sm:p-6 border border-white/10 bg-[#181a20] transition-colors">
            {/* Main Auth Mode Tabs: Log In | Register */}
            <div className="flex items-center justify-start gap-6 border-b border-white/10 mb-5 pb-2.5">
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  setAuthError(null);
                  setAuthMode('login');
                }}
                className={`relative pb-1 text-base font-bold transition-colors cursor-pointer rounded-none bg-transparent ${
                  authMode === 'login' ? 'text-[#00c076]' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Log In
                {authMode === 'login' && (
                  <span className="absolute bottom-[-11px] left-0 right-0 h-0.5 bg-[#00c076] rounded-full" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  setAuthError(null);
                  setAuthMode('register');
                }}
                className={`relative pb-1 text-base font-bold transition-colors cursor-pointer rounded-none bg-transparent ${
                  authMode === 'register' ? 'text-[#00c076]' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Register
                {authMode === 'register' && (
                  <span className="absolute bottom-[-11px] left-0 right-0 h-0.5 bg-[#00c076] rounded-full" />
                )}
              </button>
            </div>

            {dbHealth?.status === 'error' && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-bold text-rose-300">Database Connection Issue</div>
                      <p className="text-[11px] text-rose-200/90 mt-0.5 break-words">
                        {dbHealth.error || 'MongoDB service is currently unreachable.'}
                      </p>
                      {dbHealth.diagnostics && (
                        <p className="text-[10px] text-zinc-400 mt-1">
                          Runtime: {dbHealth.diagnostics.runtime === 'railway' ? 'Railway' : 'Preview'}
                          {dbHealth.diagnostics.detectedKeys.length > 0
                            ? ` · Keys: ${dbHealth.diagnostics.detectedKeys
                                .slice(0, 4)
                                .map((k) => `${k.key} (${k.state})`)
                                .join(', ')}`
                            : ' · No DB URI env variables detected'}
                        </p>
                      )}
                    </div>
                  </div>
                  {onRefreshHealth && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playClick();
                        onRefreshHealth();
                      }}
                      className="p-1.5 rounded-lg bg-[#161b22] border border-white/10 text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                      title="Recheck Database Connection"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {authError && (
              <div className="mb-4 p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            {/* Sub Method Selector: Email | Mobile | QR */}
            <div className="flex items-center gap-2 mb-5">
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  setAuthError(null);
                  setInputMethod('email');
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  inputMethod === 'email'
                    ? 'bg-[#00c076]/15 text-[#00c076] border border-[#00c076]/30'
                    : 'bg-[#161b22] text-zinc-400 border border-white/5 hover:text-zinc-200'
                }`}
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>Email</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  setAuthError(null);
                  setInputMethod('phone');
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  inputMethod === 'phone'
                    ? 'bg-[#00c076]/15 text-[#00c076] border border-[#00c076]/30'
                    : 'bg-[#161b22] text-zinc-400 border border-white/5 hover:text-zinc-200'
                }`}
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>Mobile</span>
              </button>
            </div>

            {/* Email or Mobile Form View */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
                {inputMethod === 'email' && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Email
                    </label>
                    <div className="relative">
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email address"
                        required
                        className="w-full h-10 px-3.5 bg-[#161b22] border border-white/10 focus:border-[#00c076] rounded-xl text-xs font-medium font-sans text-white placeholder:font-sans placeholder:text-zinc-500 focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                )}

                {inputMethod === 'phone' && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Phone Number
                    </label>
                    <div className="flex gap-2">
                      <div className="relative w-22 shrink-0">
                        <select
                          value={phoneCountry}
                          onChange={(e) => setPhoneCountry(e.target.value)}
                          className="w-full h-10 pl-2.5 pr-6 bg-[#161b22] border border-white/10 focus:border-[#00c076] rounded-xl text-xs font-medium font-sans text-[#00c076] appearance-none focus:outline-none cursor-pointer"
                        >
                          <option value="+1">+1</option>
                          <option value="+44">+44</option>
                          <option value="+86">+86</option>
                          <option value="+62">+62</option>
                          <option value="+251">+251</option>
                          <option value="+81">+81</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                      </div>

                      <div className="relative flex-1">
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Phone number"
                          required
                          className="w-full h-10 px-3.5 bg-[#161b22] border border-white/10 focus:border-[#00c076] rounded-xl text-xs font-medium font-sans text-white placeholder:font-sans placeholder:text-zinc-500 focus:outline-none transition-colors"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Password Field */}
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      required
                      className="w-full h-10 pl-3.5 pr-9 bg-[#161b22] border border-white/10 focus:border-[#00c076] rounded-xl text-xs font-medium font-sans text-white placeholder:font-sans placeholder:text-zinc-500 focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-[#00c076] p-1 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Referral Code (Shown on Register) */}
                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Referral Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value)}
                      placeholder="Referral Code"
                      className="w-full h-10 px-3.5 bg-[#161b22] border border-white/10 focus:border-[#00c076] rounded-xl text-xs font-medium font-sans text-[#00c076] placeholder:font-sans placeholder:text-zinc-500 uppercase tracking-wider focus:outline-none"
                    />
                  </div>
                )}

                {/* Checkbox Options */}
                {authMode === 'login' ? (
                  <div className="flex items-center justify-between text-xs py-0.5">
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-white/10 bg-[#161b22] text-[#00c076] focus:ring-0 w-3.5 h-3.5 accent-[#00c076]"
                      />
                      <span className="font-medium">Remember me</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playClick();
                        setInfoModal('forgot');
                      }}
                      className="text-[#00c076] font-medium hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                ) : (
                  <div className="text-xs py-0.5">
                    <label className="flex items-start gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={agreeTerms}
                        onChange={(e) => setAgreeTerms(e.target.checked)}
                        required
                        className="rounded border-white/10 bg-[#161b22] text-[#00c076] focus:ring-0 w-3.5 h-3.5 accent-[#00c076] mt-0.5"
                      />
                      <span className="text-zinc-400 font-medium leading-snug">
                        I agree to{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            soundFx.playClick();
                            setInfoModal('terms');
                          }}
                          className="text-[#00c076] underline cursor-pointer"
                        >
                          Terms
                        </button>{' '}
                        and{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            soundFx.playClick();
                            setInfoModal('privacy');
                          }}
                          className="text-[#00c076] underline cursor-pointer"
                        >
                          Privacy
                        </button>.
                      </span>
                    </label>
                  </div>
                )}

                {/* Main Submit Action Button */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-10 rounded-xl liquid-btn-primary font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 mt-1"
                >
                  {isLoading ? (
                    <span>Authenticating...</span>
                  ) : (
                    <>
                      <span>{authMode === 'login' ? 'Log In' : 'Register'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </form>
          </div>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="w-full border-t border-white/10 py-3 px-4 sm:px-6 text-center text-xs font-medium text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0 bg-[#0d1117]">
        <div>© 2026 NEXUS. All rights reserved.</div>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setInfoModal('privacy');
            }}
            className="hover:text-[#00c076] cursor-pointer"
          >
            Privacy
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setInfoModal('terms');
            }}
            className="hover:text-[#00c076] cursor-pointer"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setInfoModal('support');
            }}
            className="hover:text-[#00c076] cursor-pointer"
          >
            Support
          </button>
        </div>
      </footer>

      {infoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInfoModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#181a20] border border-white/10 p-5 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-sm font-bold text-white">
                {infoModal === 'forgot' && 'Password Recovery'}
                {infoModal === 'terms' && 'Terms of Service'}
                {infoModal === 'privacy' && 'Privacy Policy'}
                {infoModal === 'support' && 'Nexus Support Center'}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-zinc-300 leading-relaxed">
              {infoModal === 'forgot' &&
                'If you forgot your credentials, you can register a new account on the Register tab with your preferred email or phone number and password.'}
              {infoModal === 'terms' &&
                'Nexus Trading Exchange is a simulated trading platform using live public market feeds and virtual paper balances for strategy testing and education.'}
              {infoModal === 'privacy' &&
                'Your trading state, alerts, and workspace preferences are stored securely in your MongoDB profile. No real funds or financial credentials are collected.'}
              {infoModal === 'support' &&
                'Need assistance with your portfolio or live market streams? Use the Asset Faucet on the Assets page to manage your testnet balance.'}
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-4 py-1.5 rounded-xl bg-[#00c076] text-black font-bold cursor-pointer hover:bg-[#00d684]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
