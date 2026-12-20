import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { AvisosProvider, SesionProvider } from './lib/contexto';
import './index.css';

if (localStorage.getItem('tema') === 'oscuro') document.documentElement.classList.add('dark');

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1 }, mutations: { retry: 0 } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <HashRouter>
        <AvisosProvider>
          <SesionProvider>
            <App />
          </SesionProvider>
        </AvisosProvider>
      </HashRouter>
    </QueryClientProvider>
  </StrictMode>,
);
