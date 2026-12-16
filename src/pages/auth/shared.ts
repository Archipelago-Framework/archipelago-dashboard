import { invalidFields } from '@/api/client.ts';

export const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
export const EMAIL_MAX = 254;

export function backendErrors(error: Error | null, messages: Record<string, string>): { fields: Record<string, string>; form: string | null } {
  if (!error) return { fields: {}, form: null };
  const named = invalidFields(error).filter((field) => field in messages);
  if (named.length) return { fields: Object.fromEntries(named.map((field) => [field, messages[field]!])), form: null };
  return { fields: {}, form: error.message };
}
