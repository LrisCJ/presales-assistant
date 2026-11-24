import React from 'react';
import { Route, Routes } from 'react-router-dom';

import DashboardPage from './pages/Dashboard';
import AskPage from './pages/Ask';
import DocDetailPage from './pages/Docs/DocDetail';
import DocsPage from './pages/Docs';
import RecordDetailPage from './pages/Records/RecordDetail';
import RecordsPage from './pages/Records';
import SolutionPage from './pages/Solution';
import Layout from './components/Layout';
import NotFound from './pages/NotFound/NotFound';

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="docs" element={<DocsPage />} />
        <Route path="docs/:id" element={<DocDetailPage />} />
        <Route path="ask" element={<AskPage />} />
        <Route path="solution" element={<SolutionPage />} />
        <Route path="records" element={<RecordsPage />} />
        <Route path="records/:id" element={<RecordDetailPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;
