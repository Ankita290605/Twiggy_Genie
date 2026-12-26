import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './providers/AuthProvider';
import { ThemeProvider } from './providers/ThemeProvider';
import { WorkspaceProvider } from './providers/WorkspaceProvider';
import { App } from './app/App';
import './styles/index.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10000 }, mutations: { retry: false } } });
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><ThemeProvider><AuthProvider><WorkspaceProvider><App /></WorkspaceProvider></AuthProvider></ThemeProvider></QueryClientProvider></StrictMode>);
