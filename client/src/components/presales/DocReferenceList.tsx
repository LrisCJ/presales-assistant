import { Link } from 'react-router-dom';
import { BookOpenText } from 'lucide-react';

import { DocCategoryBadge } from '@/components/presales/badges';
import type { AiContextDoc } from '@shared/api.interface';

interface DocReferenceListProps {
  docs: AiContextDoc[];
}

const DocReferenceList = ({ docs }: DocReferenceListProps) => {
  if (docs.length === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-muted/60 p-4">
      <p className="scale-rule text-xs font-medium text-foreground">引用资料</p>
      <ul className="mt-3 space-y-2">
        {docs.map((doc) => (
          <li key={doc.id}>
            <Link
              to={`/docs/${doc.id}`}
              className="flex items-center gap-2 text-sm text-foreground/85 transition-colors duration-200 hover:text-primary"
            >
              <BookOpenText className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{doc.name}</span>
              {doc.model ? (
                <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                  {doc.model}
                </span>
              ) : null}
              {doc.sku ? (
                <span className="tnum shrink-0 rounded-sm bg-muted px-1 text-[11px] text-muted-foreground">
                  SKU {doc.sku}
                </span>
              ) : null}
              <DocCategoryBadge category={doc.category} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default DocReferenceList;
