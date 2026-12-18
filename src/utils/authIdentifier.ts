export type AccountInputMethod = 'email' | 'phone' | 'username';

/**
 * Canonical account identifier normalization matching backend server/utils/http.ts.
 * Ensures consistent identifier resolution across LoginPage, UserAuthModal, and API requests.
 */
export function normalizeAccountIdentifier(
  rawInput: string,
  method?: AccountInputMethod
): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  if (method === 'phone') {
    const digits = trimmed.replace(/\D/g, '');
    return digits ? `trader_${digits}` : '';
  }

  if (method === 'email' || trimmed.includes('@')) {
    const localPart = trimmed.split('@')[0] || '';
    return localPart.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
  }

  return trimmed.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
}

export function buildDisplayName(
  rawInput: string,
  method: AccountInputMethod = 'username',
  phoneCountry: string = ''
): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return 'Trader';

  if (method === 'email' || trimmed.includes('@')) {
    return trimmed.split('@')[0] || 'Trader';
  }

  if (method === 'phone') {
    const digits = trimmed.replace(/\D/g, '');
    const tail = digits.slice(-4);
    const prefix = phoneCountry ? `${phoneCountry} ` : '';
    return tail ? `Trader ${prefix}${tail}` : 'Trader';
  }

  return trimmed;
}
