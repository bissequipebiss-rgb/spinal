const SESSION_KEY = 'spinal.session';

// Credenciais de demonstração: não há backend, a verificação é feita no navegador.
const DEMO_USERS: Record<string, string> = {
  'joao@reisebalbinoadv.com': '123456',
};

export function authenticate(email: string, password: string): boolean {
  const expected = DEMO_USERS[email.trim().toLowerCase()];
  return expected !== undefined && expected === password;
}

export function readSession(): string | null {
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function writeSession(email: string): void {
  try {
    window.localStorage.setItem(SESSION_KEY, email.trim().toLowerCase());
  } catch {
    // Sem armazenamento disponível: a sessão vale até recarregar a página.
  }
}

export function clearSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignorado.
  }
}
