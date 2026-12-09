import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useConsistencyCandidates, useConsistencyCheck } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import type { ConsistencyCandidate } from '@shared/api.interface';

interface CheckPanelProps {
  onChecked: () => void;
}

const ConsistencyCheckPanel = ({ onChecked }: CheckPanelProps) => {
  const { data: candidates } = useConsistencyCandidates();
  const check = useConsistencyCheck();
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string>('');

  const filtered: ConsistencyCandidate[] = useMemo(() => {
    const lower: string = keyword.trim().toLowerCase();
    const list: ConsistencyCandidate[] = candidates ?? [];
    const matched: ConsistencyCandidate[] = lower
      ? list.filter((item: ConsistencyCandidate) =>
          item.productName.toLowerCase().includes(lower),
        )
      : list;
    return matched.slice(0, 50);
  }, [candidates, keyword]);

  const current: ConsistencyCandidate | undefined = useMemo(
    () =>
      (candidates ?? []).find(
        (item: ConsistencyCandidate) => item.productName === selected,
      ),
    [candidates, selected],
  );

  const runCheck = (): void => {
    if (!current) {
      toast.error('请先选择要检测的产品');
      return;
    }
    check.mutate(
      {
        sku: current.sku ?? undefined,
        productName: current.productName,
        productUrl: current.productUrl ?? undefined,
      },
      {
        onSuccess: (result) => {
          toast.success(
            `检测完成：冲突 ${result.conflicts.length} 项，自动补充 ${result.autoFilled} 项`,
          );
          if (result.note) toast.info(result.note);
          onChecked();
        },
        onError: (error: unknown) => {
          toast.error(getApiErrorMessage(error, '检测失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="scale-rule flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-foreground">发起检测</h2>
        <span className="text-xs text-muted-foreground">
          以商详页与参数对比表为官方来源，比对资料库里的技术参数
        </span>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索产品名 / 型号"
            aria-label="搜索产品"
            className="pl-8"
          />
        </div>
        <Select
          value={selected || undefined}
          onValueChange={setSelected}
        >
          <SelectTrigger aria-label="选择产品">
            <SelectValue placeholder="选择要检测的产品" />
          </SelectTrigger>
          <SelectContent>
            {filtered.length === 0 ? (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                没有匹配的产品，换个关键字再试
              </div>
            ) : (
              filtered.map((item: ConsistencyCandidate) => (
                <SelectItem
                  key={`${item.source}-${item.productName}`}
                  value={item.productName}
                >
                  {item.productName}
                  {item.docCount > 0 ? '（已有资料）' : '（无资料）'}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
        <Button onClick={runCheck} disabled={check.isPending}>
          {check.isPending ? '检测中…' : '开始检测'}
        </Button>
      </div>

      {check.isPending ? (
        <p className="mt-3 text-xs text-muted-foreground">
          正在抓取商详页并比对参数，通常需要 10-30 秒，请勿关闭页面。
        </p>
      ) : null}
    </section>
  );
};

export default ConsistencyCheckPanel;
