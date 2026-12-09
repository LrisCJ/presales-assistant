import { useMemo, useState, type ComponentProps } from 'react';
import { ChevronDown, PackageSearch, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { PresalesDoc } from '@shared/api.interface';

export const MAX_LINKED_DOCS = 5;

type DocPickerProps = Omit<
  ComponentProps<'div'>,
  'onChange' | 'defaultValue' | 'children'
> & {
  docs: PresalesDoc[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
};

const DocPicker = ({
  docs,
  value,
  onChange,
  disabled = false,
  className,
  ...props
}: DocPickerProps) => {
  const [keyword, setKeyword] = useState('');
  const [open, setOpen] = useState(false);

  const selectedDocs: PresalesDoc[] = useMemo(
    () => docs.filter((doc: PresalesDoc) => value.includes(doc.id)),
    [docs, value],
  );

  const filteredDocs: PresalesDoc[] = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return docs;
    return docs.filter((doc: PresalesDoc) => {
      const model = doc.model?.toLowerCase() ?? '';
      const sku = doc.sku?.toLowerCase() ?? '';
      return (
        doc.name.toLowerCase().includes(kw) ||
        model.includes(kw) ||
        sku.includes(kw)
      );
    });
  }, [docs, keyword]);

  const limitReached = value.length >= MAX_LINKED_DOCS;

  const toggle = (id: string): void => {
    if (value.includes(id)) {
      onChange(value.filter((item: string) => item !== id));
      return;
    }
    if (limitReached) return;
    onChange([...value, id]);
  };

  return (
    <div className={cn('space-y-2', className)} {...props}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className="flex min-w-0 items-center gap-2">
              <PackageSearch className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">
                {value.length > 0
                  ? `已选 ${value.length} 条资料`
                  : '未选择（自动检索资料）'}
              </span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-80 max-w-[calc(100vw-3rem)] p-0"
          align="start"
        >
          <div className="border-b border-border p-2">
            <Input
              aria-label="搜索产品资料"
              placeholder="搜索资料名称、型号或 SKU"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              className="h-8"
            />
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {filteredDocs.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                没有匹配的资料
              </p>
            ) : (
              filteredDocs.map((doc: PresalesDoc) => {
                const checked = value.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-sm transition-colors duration-200',
                      checked
                        ? 'bg-accent text-accent-foreground'
                        : 'hover:bg-muted',
                      !checked && limitReached
                        ? 'cursor-not-allowed opacity-60'
                        : '',
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disabled || (!checked && limitReached)}
                      onCheckedChange={() => toggle(doc.id)}
                      aria-label={`关联 ${doc.name}`}
                      className="mt-0.5"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{doc.name}</span>
                      {doc.model || doc.sku ? (
                        <span className="tnum block truncate text-[11px] text-muted-foreground">
                          {[doc.model, doc.sku ? `SKU ${doc.sku}` : '']
                            .filter((part: string) => part.length > 0)
                            .join(' · ')}
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            <span className="tnum">
              已选 {value.length} / {MAX_LINKED_DOCS}
            </span>
            {value.length > 0 ? (
              <button
                type="button"
                className="text-primary transition-colors duration-200 hover:underline"
                onClick={() => onChange([])}
                disabled={disabled}
              >
                清空
              </button>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>

      {selectedDocs.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selectedDocs.map((doc: PresalesDoc) => (
            <Badge
              key={doc.id}
              variant="outline"
              className="max-w-full gap-1 border-border bg-muted text-[11px] font-normal text-foreground/80"
            >
              <span className="truncate">{doc.name}</span>
              {doc.sku ? (
                <span className="tnum shrink-0 text-muted-foreground">
                  SKU {doc.sku}
                </span>
              ) : null}
              <button
                type="button"
                aria-label={`取消关联 ${doc.name}`}
                onClick={() => toggle(doc.id)}
                disabled={disabled}
                className="text-muted-foreground transition-colors duration-200 hover:text-foreground disabled:opacity-50"
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default DocPicker;
