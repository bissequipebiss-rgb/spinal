import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { authenticate } from '../auth/session';

interface LoginScreenProps {
  onAuthenticated: (email: string) => void;
}

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Informe o e-mail e a senha para entrar.');
      return;
    }
    setSubmitting(true);
    setError(null);
    window.setTimeout(() => {
      if (authenticate(email, password)) {
        onAuthenticated(email.trim().toLowerCase());
        return;
      }
      setSubmitting(false);
      setPassword('');
      setError('E-mail ou senha incorretos. Confira os dados e tente de novo.');
    }, 350);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] bg-[#F4F7FB] text-[#0F172A]">
      <aside className="hidden lg:flex flex-col justify-between bg-[#0A192F] text-white px-14 py-12">
        <span className="self-start px-3.5 py-1 rounded-full bg-[#1E3A8A] border border-[#3B82F6]/50 text-lg font-editorial font-bold tracking-wider">
          SPINAL
        </span>

        <div className="max-w-md space-y-5">
          <h1 className="font-editorial text-4xl font-semibold leading-tight text-balance">
            Governança de contratos, prazos e conformidade jurídica.
          </h1>
          <p className="text-sm leading-relaxed text-[#BFDBFE] max-w-[52ch]">
            Revise cláusulas, acompanhe vencimentos e mantenha o playbook do escritório alinhado
            à legislação em vigor, com cada decisão registrada para auditoria.
          </p>
        </div>

        <p className="text-xs text-[#93C5FD]">
          Ambiente de demonstração · dados fictícios
        </p>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-2">
            <span className="lg:hidden inline-block mb-4 px-3.5 py-1 rounded-full bg-[#0A192F] text-white text-lg font-editorial font-bold tracking-wider">
              SPINAL
            </span>
            <h2 className="font-editorial text-2xl font-semibold text-[#0A192F]">
              Entrar na sua conta
            </h2>
            <p className="text-sm text-[#475569]">
              Use o e-mail do escritório e a senha cadastrada.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="block text-sm font-medium text-[#1E293B]">
                E-mail
              </label>
              <div className="relative">
                <Mail
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748B] pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'login-error' : undefined}
                  placeholder="nome@escritorio.com"
                  className="w-full h-11 pl-10 pr-3 rounded-lg bg-white border border-[#CBD5E1] text-sm placeholder:text-[#64748B] hover:border-[#94A3B8] focus:outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/20 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium text-[#1E293B]">
                Senha
              </label>
              <div className="relative">
                <Lock
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748B] pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'login-error' : undefined}
                  className="w-full h-11 pl-10 pr-11 rounded-lg bg-white border border-[#CBD5E1] text-sm hover:border-[#94A3B8] focus:outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-[#1E3A8A]/20 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center text-[#64748B] hover:text-[#0A192F] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                id="login-error"
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg bg-[#FFF1F2] border border-[#FDA4AF] text-sm text-[#9F1239]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#E11D48]" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-lg bg-[#0A192F] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#1E3A8A] active:bg-[#0F2942] disabled:opacity-70 disabled:cursor-wait transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{submitting ? 'Entrando…' : 'Entrar'}</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
