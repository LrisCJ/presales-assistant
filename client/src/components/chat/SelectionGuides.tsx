import { Compass } from 'lucide-react';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import type { SelectionGuideReference } from '@shared/api.interface';

interface SelectionGuidesProps {
  guides: SelectionGuideReference[];
}

const SelectionGuides: React.FC<SelectionGuidesProps> = ({ guides }) => {
  return (
    <div className="sources-list">
      <div className="sources-header">
        <Compass size={14} />
        <span>已检索选型指南（{guides.length}）</span>
      </div>
      {guides.map((guide: SelectionGuideReference) => (
        <div className="source-card expanded" key={guide.url}>
          <div className="source-card-body">
            <div className="source-card-section">{guide.title}</div>
            <UniversalLink
              className="source-card-link"
              to={guide.url}
              target="_blank"
              rel="noreferrer"
            >
              <span>{guide.url}</span>
            </UniversalLink>
            <div className="source-card-content">
              命中 {guide.matchedLines} 行相关条目
              {guide.fromCache ? ' · 命中网页索引缓存' : ''}
            </div>
            <details className="selection-guide-detail">
              <summary>查看命中片段</summary>
              <pre className="selection-guide-snippet">{guide.snippet}</pre>
            </details>
          </div>
        </div>
      ))}
    </div>
  );
};

export default SelectionGuides;
