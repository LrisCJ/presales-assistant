import { useMemo } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Star } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useCustomFavorites } from '@/api/custom';
import { cn } from '@/lib/utils';
import type { CustomFavoriteItem } from '@shared/api.interface';

const TABS: { to: string; label: string }[] = [
  { to: 'query', label: '选型查询' },
  { to: 'accessories', label: '配件与定制' },
  { to: 'projects', label: '定制项目' },
  { to: 'favorites', label: '我的收藏' },
  { to: 'review', label: '待审核配件' },
];

const MAX_QUICK_FAVORITES = 8;

const QuickFavorites = () => {
  const { data, isLoading } = useCustomFavorites();
  const favorites: CustomFavoriteItem[] = data ?? [];
  const recent: CustomFavoriteItem[] = useMemo(
    () => favorites.slice(0, MAX_QUICK_FAVORITES),
    [favorites],
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground"
          aria-label={`快捷收藏，共 ${favorites.length} 个产品`}
        >
          <Star
            className={cn(
              'size-3.5',
              favorites.length > 0 ? 'fill-primary text-primary' : '',
            )}
            strokeWidth={1.75}
          />
          快捷收藏
          <span className="tnum">{favorites.length}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">快捷收藏</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            点产品直接回到它的规格与箱内清单
          </p>
        </div>
        {isLoading ? (
          <p className="px-4 py-6 text-xs text-muted-foreground">正在读取收藏…</p>
        ) : recent.length === 0 ? (
          <p className="px-4 py-6 text-xs leading-relaxed text-muted-foreground">
            还没有收藏。在选型查询里点产品卡右上角的星标，收藏会出现在这里。
          </p>
        ) : (
          <ul className="max-h-72 overflow-y-auto py-1">
            {recent.map((item: CustomFavoriteItem) => (
              <li key={item.id}>
                <Link
                  to={`/custom/query?q=${encodeURIComponent(item.sku)}`}
                  className="block px-4 py-2 transition-colors duration-200 hover:bg-muted"
                >
                  <span className="block truncate text-xs font-medium text-foreground">
                    {item.productName}
                  </span>
                  <span className="tnum block text-[11px] text-muted-foreground">
                    SKU {item.sku}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-border px-4 py-2">
          <Link
            to="/custom/favorites"
            className="text-xs text-primary hover:underline"
          >
            查看全部收藏
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
};

const CustomLayout = () => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="scale-rule text-sm font-semibold text-foreground">
          轻定制工作台
        </span>
        <nav className="flex flex-wrap gap-1" aria-label="轻定制分区">
          {TABS.map((tab: { to: string; label: string }) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }: { isActive: boolean }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-xs transition-colors duration-200',
                  isActive
                    ? 'bg-secondary font-medium text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto">
          <QuickFavorites />
        </div>
      </div>

      <Outlet />
    </div>
  );
};

export default CustomLayout;
