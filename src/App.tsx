import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { useLayoutEffect, useRef } from 'react';

import './theme.css';
import './ui.css';

import { useSession, useSessionEnded } from './api/session.ts';
import Sidebar from './components/Sidebar.tsx';
import { Toaster } from './components/toast.tsx';
import LoginPage from './pages/auth/LoginPage.tsx';
import NewRunPage from './pages/new-run/NewRunPage.tsx';
import PageNotFound from './pages/not-found/PageNotFound.tsx';
import RunWorkspace from './pages/run-workspace/RunWorkspace.tsx';
import RunsPage from './pages/runs/RunsPage.tsx';
import { runsHref, useRoute } from './route.ts';

if (window.location.pathname === '/') window.history.replaceState(null, '', runsHref);

export default function App() {
  const session = useSession();
  useSessionEnded();
  const user = session.data?.user;
  if (!user)
    return (
      <>
        <LoginPage />
        <Toaster />
      </>
    );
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
    <>
      <div className="app">
        <Sidebar route={route} />
        <main ref={main} className="main">
          {route.name === 'runs' && <RunsPage />}
          {route.name === 'new' && <NewRunPage sourceId={route.sourceId} />}
          {route.name === 'run' && <RunWorkspace key={route.id} id={route.id} tab={route.tab} location={route.location} />}
          {route.name === 'not-found' && <PageNotFound />}
        </main>
      </div>
      <Toaster />
    </>
  );
}
