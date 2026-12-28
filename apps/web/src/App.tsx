import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProvider } from './theme';
import { Layout } from './components/Layout';
import { DiscoverPage } from './pages/DiscoverPage';
import { ExplorerPage } from './pages/ExplorerPage';
import { TitleDetailPage } from './pages/TitleDetailPage';
import { ComparePage } from './pages/ComparePage';
import { ListsPage } from './pages/ListsPage';
import { PeoplePage } from './pages/PeoplePage';
import { FranchisesPage } from './pages/FranchisesPage';
import { DataHealthPage } from './pages/DataHealthPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => (
  <BrowserRouter>
    <AppProvider>
      <Layout>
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
      </Layout>
    </AppProvider>
  </BrowserRouter>
);

export default App;
