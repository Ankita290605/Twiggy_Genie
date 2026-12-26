import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { AppShell } from './AppShell';

const AuthPage = lazy(() => import('../features/auth/AuthPage').then((module) => ({ default: module.AuthPage })));
const GenieWorkspace = lazy(() => import('../features/genie/GenieWorkspace').then((module) => ({ default: module.GenieWorkspace })));
const OrdersPage = lazy(() => import('../features/orders/OrdersPage').then((module) => ({ default: module.OrdersPage })));
const OrderDetailPage = lazy(() => import('../features/orders/OrderDetailPage').then((module) => ({ default: module.OrderDetailPage })));
const ProfilePage = lazy(() => import('../features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })));
const OnboardingPage = lazy(() => import('../features/profile/OnboardingPage').then((module) => ({ default: module.OnboardingPage })));

function Protected() {
  const { session, loading } = useAuth();
  if (loading) return <div className="grid min-h-dvh place-items-center bg-app text-brand" role="status">Opening your table…</div>;
  if (!session) return <Navigate to="/login" replace />;
  return <AppShell />;
}
export function App() {
  return <BrowserRouter><Suspense fallback={<div className="grid min-h-dvh place-items-center bg-app text-brand" role="status">Preparing the experience…</div>}><Routes>
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/signup" element={<AuthPage mode="signup" />} />
    <Route element={<Protected />}>
      <Route path="/" element={<GenieWorkspace />} />
      <Route path="/orders" element={<OrdersPage />} />
      <Route path="/orders/:id" element={<OrderDetailPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense></BrowserRouter>;
}
