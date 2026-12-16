import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { useEffect, useLayoutEffect, useRef } from 'react';

import './theme.css';
import './ui.css';

import { useSession, useSessionEnded } from './api/session.ts';
import Sidebar from './components/Sidebar.tsx';
import { Toaster, toastNotice } from './components/toast.tsx';
import BackendUnavailablePage from './pages/auth/BackendUnavailablePage.tsx';
import LoginPage from './pages/auth/LoginPage.tsx';
import SignupPage from './pages/auth/SignupPage.tsx';
import NewRunPage from './pages/new-run/NewRunPage.tsx';
import PageNotFound from './pages/not-found/PageNotFound.tsx';
import RunWorkspace from './pages/run-workspace/RunWorkspace.tsx';
import RunsPage from './pages/runs/RunsPage.tsx';
import { authHref, loginHref, navigate, runsHref, useRoute } from './route.ts';

if (window.location.pathname === '/') window.history.replaceState(null, '', runsHref);

const sessionExpiredNotice = () => toastNotice('Your session has expired', 'Please log in again to pick up where you left off.');

// One Toaster for the whole app, so a toast raised as the user is signed out survives the switch to the login page.
export default function App() {
  const signedOut = !useSession().data?.user;
  return (
    <>
      <SessionGate />
      <Toaster signedOut={signedOut} />
    </>
  );
}

function SessionGate() {
  const route = useRoute();
  const session = useSession();
  useSessionEnded(sessionExpiredNotice);
  const user = session.data?.user;
  const onAuthPage = route.name === 'login' || route.name === 'signup';
  const next = route.name === 'login' || route.name === 'signup' ? route.next : null;
  const loggedOut = !onAuthPage && session.isSuccess && !user;

  // Logging in from /login or /signup goes on to the page that sent the user there, or to the runs.
  useEffect(() => {
    if (user && onAuthPage) navigate(next ?? runsHref, { replace: true });
  }, [user, onAuthPage, next]);
  // A logged-out visitor anywhere else goes to /login, which brings them back to this page afterwards.
  useEffect(() => {
    if (loggedOut) navigate(authHref(loginHref, window.location.pathname + window.location.search), { replace: true });
  }, [loggedOut]);

  if (!onAuthPage && session.isPending)
    return (
      <div className="app-loading">
        <span className="page-spinner" aria-label="Loading" />
      </div>
    );

  if (!onAuthPage && session.isError) return <BackendUnavailablePage onRetry={() => void session.refetch()} retrying={session.isFetching} />;
  if (!user) return route.name === 'signup' ? <SignupPage next={next} /> : <LoginPage next={next} />;
  return <SignedIn key={user.id} />;
}

function SignedIn() {
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  const { pathname, search } = window.location;
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = 0;
  }, [pathname, search]);
  return (
    <div className="app">
      <Sidebar route={route} />
      <main ref={main} className="main">
        {route.name === 'runs' && <RunsPage />}
        {route.name === 'new' && <NewRunPage sourceId={route.sourceId} />}
        {route.name === 'run' && <RunWorkspace key={route.id} id={route.id} tab={route.tab} location={route.location} />}
        {route.name === 'not-found' && <PageNotFound />}
      </main>
    </div>
  );
}
