import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProvider } from './theme';
import { Layout } from './components/Layout';
import { DiscoverPage } from './pages/DiscoverPage';
const ExplorerPage = lazy(() => import('./pages/ExplorerPage').then((page) => ({ default: page.ExplorerPage })));
const TitleDetailPage = lazy(() => import('./pages/TitleDetailPage').then((page) => ({ default: page.TitleDetailPage })));
const ComparePage = lazy(() => import('./pages/ComparePage').then((page) => ({ default: page.ComparePage })));
const ListsPage = lazy(() => import('./pages/ListsPage').then((page) => ({ default: page.ListsPage })));
const PeoplePage = lazy(() => import('./pages/PeoplePage').then((page) => ({ default: page.PeoplePage })));
const FranchisesPage = lazy(() => import('./pages/FranchisesPage').then((page) => ({ default: page.FranchisesPage })));
const DataHealthPage = lazy(() => import('./pages/DataHealthPage').then((page) => ({ default: page.DataHealthPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((page) => ({ default: page.SettingsPage })));

export const App: React.FC = () => (
  <BrowserRouter>
    <AppProvider>
      <Layout>
        <Suspense fallback={<p role="status" className="py-8 text-sm">Loading page…</p>}>
          <Routes>
            <Route path="/" element={<DiscoverPage />} />
            <Route path="/explore" element={<ExplorerPage />} />
            <Route path="/title/:uid" element={<TitleDetailPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/lists" element={<ListsPage />} />
            <Route path="/people" element={<PeoplePage />} />
            <Route path="/franchises" element={<FranchisesPage />} />
            <Route path="/health" element={<DataHealthPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<DiscoverPage />} />
          </Routes>
        </Suspense>
      </Layout>
    </AppProvider>
  </BrowserRouter>
);

export default App;
