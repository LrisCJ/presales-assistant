import { CircuitBoard, FileText, Package } from 'lucide-react';

import type { AiContextDocLink, AiContextFileLink } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface DocLinkPanelProps {
  links: AiContextDocLink[];
}

const DocLinkPanel = ({ links }: DocLinkPanelProps) => {
  if (links.length === 0) return null;

  const boards: AiContextDocLink[] = links.filter(
    (link: AiContextDocLink) => link.category === 'board',
  );
  const others: AiContextDocLink[] = links.filter(
    (link: AiContextDocLink) => link.category !== 'board',
  );

  const renderItem = (link: AiContextDocLink) => (
    <li key={`${link.category}-${link.sku}`} className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <CircuitBoard
          className={
            link.category === 'board'
              ? 'size-3.5 shrink-0 text-primary'
              : 'size-3.5 shrink-0 text-muted-foreground'
          }
        />
        <span className="break-words text-sm font-medium text-foreground">
          {link.productName}
        </span>
        <span className="tnum rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary">
          SKU {link.sku}
        </span>
        {link.productUrl ? (
          <UniversalLink
            to={link.productUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-primary underline-offset-2 hover:underline"
          >
            商详页
          </UniversalLink>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            商详链接未登记
          </span>
        )}
      </div>
      {link.files.length > 0 ? (
        <ul className="ml-5 space-y-1">
          {link.files.map((file: AiContextFileLink) => (
            <li key={file.url} className="flex flex-wrap items-baseline gap-1.5">
              <FileText className="size-3 shrink-0 text-muted-foreground" />
              <span className="text-[11px] text-muted-foreground">
                {file.label}
              </span>
              <UniversalLink
                to={file.url}
                target="_blank"
                rel="noreferrer"
                className="break-all text-[11px] text-primary underline-offset-2 hover:underline"
              >
                {file.title}
              </UniversalLink>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );

  return (
    <div className="rounded-md border border-border bg-accent/40 p-4 transition-colors duration-200">
      <div className="flex items-center gap-1.5">
        <Package className="size-3.5 text-primary" />
        <p className="text-xs font-medium text-foreground">
          相关型号与资料链接
        </p>
      </div>
      {boards.length > 0 ? (
        <>
          <p className="mt-3 text-[11px] text-muted-foreground">载板</p>
          <ul className="mt-1.5 space-y-3">{boards.map(renderItem)}</ul>
        </>
      ) : null}
      {others.length > 0 ? (
        <>
          <p className="mt-3 text-[11px] text-muted-foreground">
            同系列整机
          </p>
          <ul className="mt-1.5 space-y-2">{others.map(renderItem)}</ul>
        </>
      ) : null}
    </div>
  );
};

export default DocLinkPanel;
