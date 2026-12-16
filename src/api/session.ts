import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { loginHref, navigate } from '@/route.ts';

import { getSession, login, logout, register, type AuthSession } from './auth.ts';
import { onSessionEnded } from './client.ts';

const SESSION_KEY = ['auth', 'session'];

export const useSession = () => useQuery({ queryKey: SESSION_KEY, queryFn: ({ signal }) => getSession(signal), staleTime: Infinity, retry: false });

// Everything cached belongs to whoever was logged in, so a change of user drops it all.
function switchUser(queryClient: QueryClient, session: AuthSession | null) {
  queryClient.setQueryData(SESSION_KEY, session);
  queryClient.removeQueries({ predicate: (query) => !(query.queryKey[0] === SESSION_KEY[0] && query.queryKey[1] === SESSION_KEY[1]) });
}

// A session that ends while the app is open (expired, or signed out elsewhere) drops back to login.
export function useSessionEnded() {
  const queryClient = useQueryClient();
  useEffect(() => onSessionEnded(() => switchUser(queryClient, null)), [queryClient]);
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) => login(email, password),
    onSuccess: (session) => switchUser(queryClient, session),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: register, onSuccess: (session) => switchUser(queryClient, session) });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      switchUser(queryClient, null);
      navigate(loginHref);
    },
  });
}
