import { lazy, Suspense, type ComponentType, type ReactNode, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import {
  Route,
  Switch,
  useLocation,
  Router as WouterRouter,
} from 'wouter';

import { ClerkProvider, useClerk } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';

import Login from '@/pages/login';
import Authorize from '@/pages/authorize';
import { TutorialProvider } from '@/tutorial/tutorial-provider';
// Sign-in and the SSO hand-off (/authorize) load first and stay small; every other page downloads on first visit.
// After a Republish the old page files are gone, so a tab opened before it reloads once to get the new ones.
const RELOADED_FOR_UPDATE = 'lenog:reloaded-for-update';
function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().then(
    page => { try { sessionStorage.removeItem(RELOADED_FOR_UPDATE); } catch { /* storage unavailable */ } return page; },
    error => {
      let reloaded = true;
      try { reloaded = sessionStorage.getItem(RELOADED_FOR_UPDATE) === '1'; sessionStorage.setItem(RELOADED_FOR_UPDATE, '1'); } catch { /* storage unavailable */ }
      if (!reloaded) { window.location.reload(); return new Promise<never>(() => {}); }
      throw error;
    },
  ));
}
const ResetPassword = lazyPage(() => import('@/pages/reset-password'));
const AppScreen = lazyPage(() => import('@/pages/app'));
const AdminScreen = lazyPage(() => import('@/pages/admin'));
const AccountProfile = lazyPage(() => import('@/pages/account-profile'));
const ChangePassword = lazyPage(() => import('@/pages/change-password'));
const RequestAccess = lazyPage(() => import('@/pages/request-access'));
const ManageAnnouncements = lazyPage(() => import('@/pages/manage-announcements'));
const SwitchSystem = lazyPage(() => import('@/pages/switch-system'));
const GeneralInfo = lazyPage(() => import('@/pages/general-info'));
const HrPage = lazyPage(() => import('@/pages/hr'));
const AllSystems = lazyPage(() => import('@/pages/all-systems'));
const CalendarPage = lazyPage(() => import('@/pages/calendar'));
const MessagePage = lazyPage(() => import('@/pages/message'));
const PhoneAppPage = lazyPage(() => import('@/pages/phone-app'));
const DevDiariesPage = lazyPage(() => import('@/pages/dev-diaries'));

const queryClient = new QueryClient();

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClientInstance = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        queryClientInstance.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, queryClientInstance]);

  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      signInUrl={`${basePath}/`}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <ClerkQueryClientCacheInvalidator />
      <TutorialProvider>
      <RoutedErrorBoundary>
        <Suspense fallback={<PageLoading />}>
        <Switch>
          <Route path="/" component={Login} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/phone-app" component={PhoneAppPage} />
          <Route path="/app" component={AppScreen} />
          <Route path="/calendar" component={CalendarPage} />
          <Route path="/message" component={MessagePage} />
          <Route path="/general-info" component={GeneralInfo} />
          <Route path="/hr" component={HrPage} />
          <Route path="/all-systems" component={AllSystems} />
          <Route path="/dev-diaries" component={DevDiariesPage} />
          <Route path="/admin" component={AdminScreen} />
          <Route path="/authorize" component={Authorize} />
          <Route path="/switch-system/:id">{params => <SwitchSystem systemId={params.id} />}</Route>
          <Route path="/switch-system"><SwitchSystem /></Route>
          <Route path="/account" component={AccountProfile} />
          <Route path="/account/password" component={ChangePassword} />
          <Route path="/account/request-access" component={RequestAccess} />
          <Route path="/manage/announcements" component={ManageAnnouncements} />
          <Route component={NotFound} />
        </Switch>
        </Suspense>
      </RoutedErrorBoundary>
      </TutorialProvider>
    </ClerkProvider>
  );
}

function PageLoading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-dvh items-center justify-center text-sm text-gray-500">
      Loading…
    </div>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* Follows the device's reduced-motion setting for every animation. */}
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <WouterRouter base={basePath}>
            <ClerkProviderWithRoutes />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}

export default App;
