import React from 'react';
import { Route, Routes } from 'react-router-dom';

import DashboardPage from './pages/Dashboard';
import AskPage from './pages/Ask';
import ChatPage from './pages/ChatPage/ChatPage';
import DocDetailPage from './pages/Docs/DocDetail';
import DocsPage from './pages/Docs';
import EvalPage from './pages/EvalPage/EvalPage';
import FaqPage from './pages/FaqPage/FaqPage';
import MaterialsPage from './pages/MaterialsPage/MaterialsPage';
import ModelsPage from './pages/ModelsPage/ModelsPage';
import RecordDetailPage from './pages/Records/RecordDetail';
import RecordsPage from './pages/Records';
import ScoringPage from './pages/ScoringPage/ScoringPage';
import SkuPage from './pages/SkuPage/SkuPage';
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
        <Route path="chat" element={<ChatPage />} />
        <Route path="materials" element={<MaterialsPage />} />
        <Route path="scoring" element={<ScoringPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="eval" element={<EvalPage />} />
        <Route path="models" element={<ModelsPage />} />
        <Route path="sku" element={<SkuPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;