import { type ReactNode, useEffect, useRef } from 'react';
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
import ResetPassword from '@/pages/reset-password';
import AppScreen from '@/pages/app';
import AdminScreen from '@/pages/admin';
import Authorize from '@/pages/authorize';
import AccountProfile from '@/pages/account-profile';
import ChangePassword from '@/pages/change-password';
import RequestAccess from '@/pages/request-access';
import ManageAnnouncements from '@/pages/manage-announcements';
import SwitchSystem from '@/pages/switch-system';
import GeneralInfo from '@/pages/general-info';
import AllSystems from '@/pages/all-systems';
import CalendarPage from '@/pages/calendar';
import MessagePage from '@/pages/message';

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
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Login} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/app" component={AppScreen} />
          <Route path="/calendar" component={CalendarPage} />
          <Route path="/message" component={MessagePage} />
          <Route path="/general-info" component={GeneralInfo} />
          <Route path="/all-systems" component={AllSystems} />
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
      </RoutedErrorBoundary>
    </ClerkProvider>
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
