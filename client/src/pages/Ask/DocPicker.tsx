import { useMemo, useState } from 'react';
import type { ComponentProps } from 'react';
import { Check, ListFilter, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { PresalesDoc } from '@shared/api.interface';

const MAX_SELECTED = 5;

interface DocPickerProps
  extends Omit<ComponentProps<'button'>, 'value' | 'onChange' | 'type'> {
  docs: PresalesDoc[];
  value: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
}

const DocPicker = ({
  docs,
  value,
  onChange,
  loading = false,
  ...triggerProps
}: DocPickerProps) => {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');

  const selectedDocs: PresalesDoc[] = useMemo(
    () => docs.filter((doc: PresalesDoc) => value.includes(doc.id)),
    [docs, value],
  );

  const filteredDocs: PresalesDoc[] = useMemo(() => {
    const term = keyword.trim().toLowerCase();
    if (!term) return docs;
    return docs.filter((doc: PresalesDoc) =>
      `${doc.name} ${doc.model ?? ''}`.toLowerCase().includes(term),
    );
  }, [docs, keyword]);

  const toggle = (id: string) => {
    if (value.includes(id)) {
      onChange(value.filter((item: string) => item !== id));
      return;
    }
    if (value.length >= MAX_SELECTED) return;
    onChange([...value, id]);
  };

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between font-normal"
            {...triggerProps}
          >
            <span className="flex min-w-0 items-center gap-2">
              <ListFilter className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">
                {value.length > 0
                  ? `已选 ${value.length} / ${MAX_SELECTED} 条资料`
                  : '选择关联资料（可选）'}
              </span>
            </span>
            <span className="tnum shrink-0 text-[11px] text-muted-foreground">
              {docs.length}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(24rem,calc(100vw-2.5rem))] p-0"
        >
          <div className="border-b border-border p-2">
            <Input
              aria-label="搜索资料名称或型号"
              placeholder="搜索资料名称或型号"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              className="h-8"
            />
          </div>
          {loading ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((row: number) => (
                <Skeleton key={row} className="h-8 w-full" />
              ))}
            </div>
          ) : filteredDocs.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              没有匹配的已发布资料
            </p>
          ) : (
            <ScrollArea className="h-64">
              <ul className="p-1">
                {filteredDocs.map((doc: PresalesDoc) => {
                  const checked: boolean = value.includes(doc.id);
                  const disabled: boolean =
                    !checked && value.length >= MAX_SELECTED;
                  const optionId = `ask-doc-option-${doc.id}`;
                  return (
                    <li key={doc.id}>
                      <div
                        className={cn(
                          'flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors duration-200 hover:bg-muted',
                          disabled && 'opacity-50',
                        )}
                      >
                        <Checkbox
                          id={optionId}
                          checked={checked}
                          disabled={disabled}
                          aria-label={`选择 ${doc.name}`}
                          onCheckedChange={() => toggle(doc.id)}
                        />
                        <label
                          htmlFor={optionId}
                          className={cn(
                            'min-w-0 flex-1',
                            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                          )}
                        >
                          <span className="block truncate text-foreground">
                            {doc.name}
                          </span>
                          {doc.model ? (
                            <span className="tnum block truncate text-[11px] text-muted-foreground">
                              {doc.model}
                            </span>
                          ) : null}
                        </label>
                        {checked ? (
                          <Check className="size-3.5 shrink-0 text-primary" />
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </ScrollArea>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            <span className="min-w-0 truncate">
              最多 {MAX_SELECTED} 条，不选则由系统自动检索
            </span>
            {value.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange([])}
              >
                清空
              </Button>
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
              className="gap-1 border-border bg-accent/60 text-[11px] font-normal text-accent-foreground"
            >
              <span className="max-w-[10rem] truncate">{doc.name}</span>
              <button
                type="button"
                aria-label={`移除关联资料 ${doc.name}`}
                className="opacity-60 transition-opacity duration-200 hover:opacity-100"
                onClick={() => toggle(doc.id)}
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
