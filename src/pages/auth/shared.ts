import { useState } from 'react';

import { invalidFields } from '@/api/client.ts';

export const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
export const EMAIL_MAX = 254;

// The last attempt's error, kept while the next attempt is in flight so the form doesn't jump as it vanishes and comes back.
export function useSettledError(mutation: { error: Error | null; isPending: boolean }): Error | null {
  const [settled, setSettled] = useState<Error | null>(null);
  if (!mutation.isPending && mutation.error !== settled) setSettled(mutation.error);
  return mutation.isPending ? settled : mutation.error;
}

export function backendErrors(error: Error | null, messages: Record<string, string>): { fields: Record<string, string>; form: string | null } {
  if (!error) return { fields: {}, form: null };
  const named = invalidFields(error).filter((field) => field in messages);
  if (named.length) return { fields: Object.fromEntries(named.map((field) => [field, messages[field]!])), form: null };
  return { fields: {}, form: error.message };
}
