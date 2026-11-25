import { Search } from 'lucide-react';
import type { WebSearchInfo } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface SearchSourcesProps {
  webSearch: WebSearchInfo;
}

const SNIPPET_PREVIEW_CHARS = 160;

const SearchSources = ({ webSearch }: SearchSourcesProps) => {
  if (webSearch.results.length === 0) return null;

  return (
    <div className="sources-list">
      <div className="sources-header">
        <Search size={14} />
        <span>联网搜索资料（{webSearch.results.length}）</span>
        {webSearch.provider && (
          <span className="search-provider-badge">{webSearch.provider}</span>
        )}
      </div>
      {webSearch.results.map((item) => (
        <div className="source-card expanded" key={item.url}>
          <div className="source-card-body">
            <div className="source-card-section">
              [搜索{item.index}] {item.title}
            </div>
            <UniversalLink
              className="source-card-link"
              to={item.url}
              target="_blank"
              rel="noreferrer"
            >
              <span>{item.url}</span>
            </UniversalLink>
            {item.snippet && (
              <div className="source-card-content">
                {item.snippet.length > SNIPPET_PREVIEW_CHARS
                  ? `${item.snippet.slice(0, SNIPPET_PREVIEW_CHARS)}…`
                  : item.snippet}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

export default SearchSources;
