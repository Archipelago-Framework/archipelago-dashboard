const PASSWORD_MAX = 128;

const passwordLength = (password: string) => [...password.normalize('NFKC')].length;

export const PASSWORD_RULES: { label: string; met: (password: string) => boolean; missing: string }[] = [
  { label: '8 characters', met: (password) => passwordLength(password) >= 8, missing: 'Use at least 8 characters.' },
  { label: 'Uppercase', met: (password) => /\p{Lu}/u.test(password), missing: 'Add an uppercase letter.' },
  { label: 'Lowercase', met: (password) => /\p{Ll}/u.test(password), missing: 'Add a lowercase letter.' },
  { label: 'Number', met: (password) => /\p{N}/u.test(password), missing: 'Add a number.' },
  { label: 'Symbol', met: (password) => /[^\p{L}\p{N}\s]/u.test(password), missing: 'Add a symbol, such as ! or #.' },
];

export function passwordProblem(password: string): string | null {
  if (passwordLength(password) > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  return PASSWORD_RULES.find((rule) => !rule.met(password))?.missing ?? null;
}
