import { useState, type FormEvent } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { api } from '../lib/api.ts';
import { BrandImage } from './BrandImage.tsx';

interface AdminAuthGateProps {
  brandName: string;
  logoUrl: string;
  needsSetup: boolean;
  onAuthenticated: (username: string) => void;
  onBackToStorefront: () => void;
}

export function AdminAuthGate({
  brandName,
  logoUrl,
  needsSetup,
  onAuthenticated,
  onBackToStorefront,
}: AdminAuthGateProps) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = needsSetup
        ? await api.setupAdmin(username.trim() || 'admin', password)
        : await api.loginAdmin(username.trim(), password);
      onAuthenticated(res.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#FAF9F7] px-4 py-8 sm:py-12">
      <div className="w-full max-w-md border border-[#E6E0D8] bg-[#FFFFFF] p-5 sm:p-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#E6E0D8] bg-[#F3EFE9] sm:h-12 sm:w-12">
            <BrandImage src={logoUrl} alt={brandName} className="h-full w-full object-cover" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-xl font-semibold leading-none text-[#241711] sm:text-2xl">{brandName}</p>
            <p className="mt-1 text-xs text-[#65564D]">Cafe Administration</p>
          </div>
        </div>

        <div className="mt-8 border-t border-[#E6E0D8] pt-6">
          <div className="flex items-center gap-2 text-[#241711]">
            <Lock className="h-4 w-4 text-[#4B6443]" />
            <h1 className="text-base font-semibold">
              {needsSetup ? 'Create Admin Password' : 'Sign In to Admin'}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-[#65564D]">
            {needsSetup
              ? 'First-time setup. Choose a username and password to protect menu editing, orders, and Ramadan publishing controls.'
              : 'Enter your administrator credentials to manage the storefront, menu catalog, Ramadan publishing, and incoming orders.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-user" className="block text-xs font-medium text-[#241711]">
                Username
              </label>
              <input
                id="admin-user"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-xs font-medium text-[#241711]">
                Password
              </label>
              <input
                id="admin-pass"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                placeholder="Minimum 6 characters"
                className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
              />
            </div>

            {needsSetup && (
              <div>
                <label htmlFor="admin-pass-confirm" className="block text-xs font-medium text-[#241711]">
                  Confirm Password
                </label>
                <input
                  id="admin-pass-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
                />
              </div>
            )}

            {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#241711] text-sm font-medium text-[#FAF9F7] transition-colors hover:bg-[#4A2511] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Please wait...' : needsSetup ? 'Complete Setup & Open Admin' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>

      <button
        type="button"
        onClick={onBackToStorefront}
        className="mt-6 inline-flex items-center gap-2 text-sm text-[#65564D] hover:text-[#241711] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Return to Cafe Storefront</span>
      </button>
    </div>
  );
}
