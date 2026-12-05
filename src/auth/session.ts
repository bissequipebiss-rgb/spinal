const SESSION_KEY = 'spinal.session';
const REMEMBERED_EMAIL_KEY = 'spinal.rememberedEmail';

// Credenciais de demonstração: não há backend, a verificação é feita no navegador.
const DEMO_USERS: Record<string, string> = {
  'joao@reisebalbinoadv.com': '123456',
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function authenticate(email: string, password: string): boolean {
  const expected = DEMO_USERS[normalizeEmail(email)];
  return expected !== undefined && expected === password;
}

function safeGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Sem armazenamento disponível: a sessão vale até recarregar a página.
  }
}

function safeRemove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignorado.
  }
}

export function readSession(): string | null {
  return safeGet(window.localStorage, SESSION_KEY) ?? safeGet(window.sessionStorage, SESSION_KEY);
}

/** `remember` mantém a sessão após fechar o navegador; sem ela, a sessão dura até fechar a aba. */
export function writeSession(email: string, remember = true): void {
  const normalized = normalizeEmail(email);
  clearSession();
  safeSet(remember ? window.localStorage : window.sessionStorage, SESSION_KEY, normalized);
  if (remember) {
    safeSet(window.localStorage, REMEMBERED_EMAIL_KEY, normalized);
  } else {
    safeRemove(window.localStorage, REMEMBERED_EMAIL_KEY);
  }
}

export function clearSession(): void {
  safeRemove(window.localStorage, SESSION_KEY);
  safeRemove(window.sessionStorage, SESSION_KEY);
}

export function readRememberedEmail(): string {
  return safeGet(window.localStorage, REMEMBERED_EMAIL_KEY) ?? '';
}
