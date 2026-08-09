const KEY = 'hoichan_remember_v1';

export type RememberedAuth = {
  email: string;
  password: string;
};

export function loadRememberedAuth(): RememberedAuth | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<RememberedAuth>;
    if (!d.email || !d.password) return null;
    return { email: String(d.email), password: String(d.password) };
  } catch {
    return null;
  }
}

export function saveRememberedAuth(email: string, password: string): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ email: email.trim(), password }),
    );
  } catch {
    /* ignore quota */
  }
}

export function clearRememberedAuth(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function isRememberEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
