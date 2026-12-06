import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Lock, Mail, User, LogIn, UserPlus, AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';

export const AuthScreen: React.FC = () => {
  const { isConfigured, authError, clearAuthError, signIn, signUp, signInWithGoogle } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const isBusy = submitting || oauthLoading;

  const switchMode = (nextMode: 'login' | 'signup') => {
    if (isBusy) return;
    setMode(nextMode);
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();

    if (!isConfigured) {
      setLocalError('Supabase credentials are missing. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
      return;
    }

    setOauthLoading(true);
    const { error } = await signInWithGoogle();
    if (error) {
      setLocalError(error);
      setOauthLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();

    if (!isConfigured) {
      setLocalError('Supabase credentials are missing. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters long.');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setLocalError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const { error } = await signIn(trimmedEmail, password);
        if (error) {
          setLocalError(error);
        }
      } else {
        const { error, needsEmailVerification } = await signUp(trimmedEmail, password, fullName);
        if (error) {
          setLocalError(error);
        } else if (needsEmailVerification) {
          setInfoMessage(
            `Verification link sent to ${trimmedEmail}. Please confirm your email address, then sign in.`
          );
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-4 sm:p-8 font-mono relative overflow-hidden">
      {/* Subtle CAD Grid Backdrop */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, #1e3a8a 1px, transparent 1px), linear-gradient(to bottom, #1e3a8a 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      <div className="w-full max-w-md bg-surface-container-low border border-outline-variant/40 rounded-xl shadow-2xl overflow-hidden relative z-10">
        {/* Top Engineering Header */}
        <div className="p-6 border-b border-outline-variant/25 bg-surface-container">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-secondary-fixed uppercase tracking-widest">
                E-MOTION CAE PLATFORM
              </div>
              <h1 className="text-xl font-bold text-on-surface mt-1">
                EV Chassis Load Analyzer
              </h1>
            </div>
            <div className="w-10 h-10 rounded-lg bg-secondary-container/15 border border-secondary-container/40 flex items-center justify-center text-secondary-fixed">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs font-sans text-on-surface-variant mt-2">
            Sign in or create an engineering account to access Dashboard, Project Inputs, 3D Simulation, Analysis, and Reports.
          </p>
        </div>

        {/* Auth Form Body */}
        <div className="p-6 space-y-5">
          {/* Missing Configuration Warning */}
          {!isConfigured && (
            <div className="bg-amber-950/40 border border-amber-500/50 rounded-lg p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="font-sans space-y-1">
                <div className="font-bold font-mono text-amber-300">Supabase Not Configured</div>
                <p>
                  Set <code className="text-cyan-300 font-mono">VITE_SUPABASE_URL</code> and{' '}
                  <code className="text-cyan-300 font-mono">VITE_SUPABASE_ANON_KEY</code> in{' '}
                  <code className="text-cyan-300 font-mono">.env.local</code> (or GitHub Actions Secrets) to enable login.
                </p>
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 bg-surface-container p-1 rounded-lg border border-outline-variant/30 text-xs">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 rounded font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'login'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`py-2 rounded font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === 'signup'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> Create Account
            </button>
          </div>

          {infoMessage && (
            <div className="bg-emerald-950/40 border border-emerald-500/50 text-emerald-300 p-3 rounded-lg text-xs font-sans flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {displayError && (
            <div className="bg-error-container/50 border border-error/50 text-on-error-container p-3 rounded-lg text-xs font-sans flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-error shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-on-surface-variant font-medium block">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Mercer"
                    autoComplete="name"
                    disabled={isBusy}
                    className="w-full bg-surface-container-highest text-on-surface pl-9 pr-3 py-2.5 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-on-surface-variant font-medium block">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@example.com"
                  autoComplete="email"
                  disabled={isBusy}
                  className="w-full bg-surface-container-highest text-on-surface pl-9 pr-3 py-2.5 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-on-surface-variant font-medium block">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  disabled={isBusy}
                  className="w-full bg-surface-container-highest text-on-surface pl-9 pr-3 py-2.5 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none disabled:opacity-60"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label className="text-on-surface-variant font-medium block">Confirm Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    disabled={isBusy}
                    className="w-full bg-surface-container-highest text-on-surface pl-9 pr-3 py-2.5 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy || !isConfigured}
              className="w-full py-2.5 px-4 bg-secondary-container text-on-secondary-container font-bold rounded-lg hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg"
            >
              {submitting ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-on-secondary-container border-t-transparent rounded-full animate-spin" />
                  {mode === 'login' ? 'Signing In...' : 'Creating Account...'}
                </>
              ) : mode === 'login' ? (
                <>
                  <LogIn className="w-4 h-4" /> Sign In to Workspace
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" /> Register Account
                </>
              )}
            </button>
          </form>

          {/* OAuth Divider */}
          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-outline-variant/30" />
            <span className="px-3 text-[10px] text-on-surface-variant uppercase tracking-wider">
              or continue with
            </span>
            <div className="flex-grow border-t border-outline-variant/30" />
          </div>

          {/* Google OAuth Button */}
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={isBusy || !isConfigured}
            className="w-full py-2.5 px-4 bg-surface-container-high hover:bg-surface-bright text-on-surface font-semibold text-xs rounded-lg border border-outline-variant/50 hover:border-secondary-fixed/60 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center gap-2.5 shadow"
          >
            {oauthLoading ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-secondary-fixed border-t-transparent rounded-full animate-spin" />
                <span>Redirecting to Google...</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.225 1.16-3.24 0-5.98-2.19-6.96-5.14H1.03v3.14C3.04 21.14 7.21 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.04 14.01A7.2 7.2 0 0 1 4.66 12c0-.7.13-1.38.38-2.01V6.85H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.15l4.01-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.86 1.03 6.85l4.01 3.14c.98-2.95 3.72-5.24 6.96-5.24Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>
        </div>

        <div className="px-6 py-3 bg-surface-container-lowest border-t border-outline-variant/20 flex items-center justify-between text-[10px] text-on-surface-variant">
          <span>Supabase Auth (PKCE)</span>
          <span>All rights reserved by Rishan</span>
        </div>
      </div>
    </div>
  );
};
