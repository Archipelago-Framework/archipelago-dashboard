import { useLogout, useSession } from '@/api/session.ts';

import Icon from './Icon.tsx';
import { toastFailure } from './toast.tsx';

import './account.css';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => [...part][0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

export default function AccountCard() {
  const session = useSession();
  const logout = useLogout();
  const user = session.data?.user;
  if (!user) return null;
  return (
    <div className="account-card">
      <span className="account-avatar" aria-hidden="true">
        {initials(user.full_name)}
      </span>
      <span className="account-text">
        <strong>{user.full_name}</strong>
        <small title={user.email}>{user.email}</small>
      </span>
      <button
        type="button"
        className="account-sign-out"
        aria-label="Sign out"
        disabled={logout.isPending}
        onClick={() => logout.mutate(undefined, { onError: (error) => toastFailure("Couldn't sign out", error) })}
      >
        <Icon name="signOut" size={17} />
        <span className="account-sign-out-label">Sign out</span>
      </button>
    </div>
  );
}
