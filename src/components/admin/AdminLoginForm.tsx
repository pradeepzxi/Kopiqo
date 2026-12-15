import { type FormEvent, useState } from 'react';
import { Loader2, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { loginAdmin } from '../../lib/api';

interface AdminLoginFormProps {
  onSuccess: (username: string) => void;
}

export function AdminLoginForm({ onSuccess }: AdminLoginFormProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Enter both admin username and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await loginAdmin(username.trim(), password);
      if (session.authenticated && session.username) {
        setPassword('');
        onSuccess(session.username);
      } else {
        setError('Authentication failed.');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to sign in to Admin panel.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-paper-grid flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-lg sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-950 text-white">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-blue-700 uppercase">
              Server-Authenticated Access
            </p>
            <h1 className="font-display text-xl font-bold text-zinc-950">
              Kopiqo Admin Sign In
            </h1>
          </div>
        </div>

        <p className="mt-3 text-sm text-zinc-600">
          Sign in with your operator credentials to inspect orders, download
          PDFs, manage pricing, and upload payment QR codes.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="admin-username"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-700"
            >
              <User className="h-3.5 w-3.5 text-zinc-400" />
              Username
            </label>
            <input
              id="admin-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
              }}
              placeholder="Admin username"
              autoFocus
              className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-700"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="Enter admin password"
              className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
