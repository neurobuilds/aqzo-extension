import { useEffect } from 'react';
import { ArrowRight, Check, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuthStore, useThemeStore } from '../stores/useStore';

function GoogleMark() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export default function Login() {
  const { login, loginWithGoogle, isLoading, error, clearError } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();

  useEffect(() => () => clearError(), [clearError]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f6f9] px-5 py-6 text-[#172338] dark:bg-[#0c1522] dark:text-slate-100">
      <section className="w-full max-w-sm rounded-3xl border border-[#dfe6ef] bg-white p-6 shadow-[0_24px_80px_-44px_rgba(24,59,103,.55)] dark:border-[#2a394b] dark:bg-[#121e2c]">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="Aqzo" className="h-10 w-10 object-contain" />
            <div>
              <p className="text-lg font-bold tracking-tight">Aqzo</p>
              <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">LinkedIn companion</p>
            </div>
          </div>
          <button type="button" onClick={toggleTheme} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" aria-label="Toggle theme">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="mt-10">
          <p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#52769a] dark:text-[#9dc2e8]">One account, one workspace</p>
          <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-.04em]">Continue with your Aqzo account.</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">If you already use Aqzo in your browser, Google will reuse that signed-in account here whenever possible.</p>
        </div>

        <button type="button" onClick={() => login()} disabled={isLoading} className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-[#183b67] px-4 text-sm font-semibold text-white transition hover:bg-[#102e54] disabled:cursor-not-allowed disabled:opacity-60">
          <img src="/favicon.svg" alt="" className="h-6 w-6 object-contain" />
          {isLoading ? 'Connecting to Aqzo…' : 'Continue with Aqzo'}
          {!isLoading && <ArrowRight className="h-4 w-4 text-white/70" />}
        </button>

        <button type="button" onClick={loginWithGoogle} disabled={isLoading} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#d9e2eb] bg-white px-4 text-sm font-semibold text-[#183b67] transition hover:bg-[#f5f8fb] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#34465c] dark:bg-[#172639] dark:text-[#c2dcf2] dark:hover:bg-[#20334a]">
          <GoogleMark />
          Sign in with Google separately
        </button>

        {error && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">{error}</p>}

        <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          <p className="flex items-center gap-2"><Check className="h-4 w-4 text-[#3d776b]" /> Crawl and preview LinkedIn hiring posts</p>
          <p className="flex items-center gap-2"><Check className="h-4 w-4 text-[#3d776b]" /> Draft emails using your Aqzo profile</p>
          <p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#3d776b]" /> Review and send from the full Aqzo workspace</p>
        </div>
      </section>
    </main>
  );
}
