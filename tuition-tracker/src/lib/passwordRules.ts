export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export interface PasswordRuleStatus {
  length: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  symbol: boolean;
}

export function getPasswordRuleStatus(password: string): PasswordRuleStatus {
  return {
    length: password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    symbol: /[^\p{L}\p{N}\s]/u.test(password),
  };
}

export function checkPasswordRules(password: unknown, nic?: unknown): string | null {
  if (typeof password !== 'string') return 'Enter a password.';
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return 'That password is too long.';
  const rules = getPasswordRuleStatus(password);
  if (!rules.uppercase) return 'Include at least one capital letter.';
  if (!rules.lowercase) return 'Include at least one lowercase letter.';
  if (!rules.number) return 'Include at least one number.';
  if (!rules.symbol) return 'Include at least one symbol.';
  if (nic && password.trim().toUpperCase() === String(nic).trim().toUpperCase()) {
    return "Your password can't be the same as your NIC.";
  }
  return null;
}
