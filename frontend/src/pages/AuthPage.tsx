import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Coffee, LogIn, UserPlus } from 'lucide-react';
import { ApiError } from '@/api/client';
import { IS_MOCK_MODE } from '@/config/env';
import { useAuth } from '@/state/AuthContext';

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const { user, login, signup } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState(IS_MOCK_MODE && mode === 'login' ? 'ali' : '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(IS_MOCK_MODE && mode === 'login' ? 'password123' : '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    const trimmedDisplay = displayName.trim();

    if (!trimmedUsername) {
      setError('Username is required.');
      return;
    }
    if (mode === 'signup' && !trimmedDisplay) {
      setError('Display name is required.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(trimmedUsername, password);
      } else {
        await signup(trimmedUsername, trimmedDisplay, password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`${err.message} (${err.code})`);
      } else {
        setError('Unable to reach BillBite server. Check connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 bg-[radial-gradient(circle_at_top,_#FFF5E4_0%,_#FBF6EE_60%,_#F4EAD8_100%)]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] shadow-[0_14px_40px_rgba(74,44,24,0.08)] p-7 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-[#D96B27] text-white flex items-center justify-center shadow-sm">
            <Coffee className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#2B1D14]">BillBite</h1>
            <p className="text-xs text-[#7D5E47]">
              Café hunt with friends — last one standing buys the treat
            </p>
          </div>
        </div>

        <h2 className="text-lg font-semibold text-[#2B1D14] mb-1">
          {mode === 'login' ? 'Sign in to your table' : 'Create your player pass'}
        </h2>
        <p className="text-sm text-[#7D5E47] mb-5">
          {mode === 'login'
            ? 'Mandatory login keeps groups, outings, and bill history accurate.'
            : 'Pick a unique username so friends can invite you to outings.'}
        </p>

        {IS_MOCK_MODE && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <strong>Dev Mock Mode active:</strong> pre-filled with demo user{' '}
            <code className="font-mono">ali</code> / <code className="font-mono">password123</code>.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="username" className="block text-sm font-medium text-[#4A3222] mb-1">
              Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. ali"
              className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3.5 py-2.5 text-sm text-[#2B1D14] placeholder:text-[#B49A83] focus:border-[#D96B27] focus:outline-none focus:ring-2 focus:ring-[#D96B27]/20"
            />
          </div>

          {mode === 'signup' && (
            <div>
              <label
                htmlFor="display_name"
                className="block text-sm font-medium text-[#4A3222] mb-1"
              >
                Display Name
              </label>
              <input
                id="display_name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ali Khan"
                className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3.5 py-2.5 text-sm text-[#2B1D14] placeholder:text-[#B49A83] focus:border-[#D96B27] focus:outline-none focus:ring-2 focus:ring-[#D96B27]/20"
              />
            </div>
          )}

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-[#4A3222] mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? '8+ characters' : '••••••••'}
              className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3.5 py-2.5 text-sm text-[#2B1D14] placeholder:text-[#B49A83] focus:border-[#D96B27] focus:outline-none focus:ring-2 focus:ring-[#D96B27]/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer"
          >
            {mode === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {submitting
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#EFE3D0] text-center text-sm text-[#7D5E47]">
          {mode === 'login' ? (
            <>
              New to BillBite?{' '}
              <Link to="/signup" className="font-semibold text-[#C15B1D] hover:underline">
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-[#C15B1D] hover:underline">
                Sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
