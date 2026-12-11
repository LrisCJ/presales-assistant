import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import DashboardPage from './pages/Dashboard';
import ChatPage from './pages/ChatPage/ChatPage';
import ConsistencyPage from './pages/Consistency';
import DocDetailPage from './pages/Docs/DocDetail';
import DocsPage from './pages/Docs';
import EvalPage from './pages/EvalPage/EvalPage';
import FaqPage from './pages/FaqPage/FaqPage';
import MaterialsPage from './pages/MaterialsPage/MaterialsPage';
import ModelsPage from './pages/ModelsPage/ModelsPage';
import ParamsPage from './pages/Params';
import RecordDetailPage from './pages/Records/RecordDetail';
import RecordsPage from './pages/Records';
import ReviewPage from './pages/Review';
import ScoringPage from './pages/ScoringPage/ScoringPage';
import SkuPage from './pages/SkuPage/SkuPage';
import SolutionPage from './pages/Solution';
import Layout from './components/Layout';
import LibraryPage from './pages/Library';
import KnowledgeLayout from './pages/Knowledge';
import CatalogLayout from './pages/Catalog';
import CatalogAuditPage from './pages/Catalog/Audit';
import CustomLayout from './pages/Custom';
import CustomQueryPage from './pages/Custom/Query';
import CustomAccessoriesPage from './pages/Custom/Accessories';
import CustomProjectsPage from './pages/Custom/Projects';
import CustomFavoritesPage from './pages/Custom/Favorites';
import CustomReviewPage from './pages/Custom/Review';
import NotFound from './pages/NotFound/NotFound';

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="knowledge" element={<KnowledgeLayout />}>
          <Route index element={<Navigate to="/knowledge/docs" replace />} />
          <Route path="docs" element={<DocsPage />} />
          <Route path="review" element={<ReviewPage />} />
          <Route path="consistency" element={<ConsistencyPage />} />
          <Route path="materials" element={<MaterialsPage />} />
          <Route path="library" element={<LibraryPage />} />
        </Route>
        <Route path="docs" element={<Navigate to="/knowledge/docs" replace />} />
        <Route path="docs/:id" element={<DocDetailPage />} />
        <Route path="review" element={<Navigate to="/knowledge/review" replace />} />
        <Route
          path="consistency"
          element={<Navigate to="/knowledge/consistency" replace />}
        />
        <Route
          path="materials"
          element={<Navigate to="/knowledge/materials" replace />}
        />
        <Route
          path="library"
          element={<Navigate to="/knowledge/library" replace />}
        />
        <Route path="catalog" element={<CatalogLayout />}>
          <Route index element={<Navigate to="/catalog/sku" replace />} />
          <Route path="sku" element={<SkuPage />} />
          <Route path="models" element={<ModelsPage />} />
          <Route path="params" element={<ParamsPage />} />
          <Route path="audit" element={<CatalogAuditPage />} />
        </Route>
        <Route path="custom" element={<CustomLayout />}>
          <Route index element={<Navigate to="/custom/query" replace />} />
          <Route path="query" element={<CustomQueryPage />} />
          <Route path="accessories" element={<CustomAccessoriesPage />} />
          <Route path="projects" element={<CustomProjectsPage />} />
          <Route path="favorites" element={<CustomFavoritesPage />} />
          <Route path="review" element={<CustomReviewPage />} />
        </Route>
        <Route path="sku" element={<Navigate to="/catalog/sku" replace />} />
        <Route path="models" element={<Navigate to="/catalog/models" replace />} />
        <Route path="params" element={<Navigate to="/catalog/params" replace />} />
        <Route path="ask" element={<Navigate to="/chat" replace />} />
        <Route path="solution" element={<SolutionPage />} />
        <Route path="records" element={<RecordsPage />} />
        <Route path="records/:id" element={<RecordDetailPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="scoring" element={<ScoringPage />} />
        <Route path="faq" element={<FaqPage />} />
        <Route path="eval" element={<EvalPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;