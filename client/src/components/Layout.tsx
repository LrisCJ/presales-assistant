import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  BookMarked,
  BookOpenText,
  FlaskConical,
  GitFork,
  History,
  LayoutDashboard,
  MessagesSquare,
  Package,
  ScrollText,
  FileStack,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { useAppInfo } from '@lark-apaas/client-toolkit/hooks/useAppInfo';

import { cn } from '@/lib/utils';
import { Image } from '@client/src/components/ui/image';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: '工作台', icon: LayoutDashboard, end: true },
  { to: '/docs', label: '技术资料', icon: BookOpenText },
  { to: '/ask', label: '售前问答', icon: MessagesSquare },
  { to: '/solution', label: '方案生成', icon: ScrollText },
  { to: '/chat', label: '智能问答', icon: Sparkles },
  { to: '/materials', label: '材料管理', icon: FileStack },
  { to: '/scoring', label: '评分分析', icon: BarChart3 },
  { to: '/faq', label: 'FAQ 库', icon: BookMarked },
  { to: '/eval', label: '回归集', icon: FlaskConical },
  { to: '/models', label: '型号关系', icon: GitFork },
  { to: '/sku', label: 'SKU 产品', icon: Package },
  { to: '/records', label: '记录', icon: History },
];

const Layout = () => {
  const { appName, appLogo } = useAppInfo();

  const brand = (
    <div className="flex min-w-0 items-center gap-2.5">
      {appLogo ? (
        <Image
          src={appLogo}
          alt=""
          className="size-8 shrink-0 rounded-md object-cover"
        />
      ) : null}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">
          {appName || '售前技术支持助手'}
        </p>
        <p className="truncate text-[11px] tracking-wide text-muted-foreground">
          产品 · 技术 · 方案
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-background md:grid md:grid-cols-[232px_1fr]">
      <aside className="hidden border-r border-sidebar-border bg-sidebar md:flex md:h-screen md:flex-col md:gap-6 md:overflow-y-auto md:p-4">
        {brand}
        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md border border-transparent px-3 py-2 text-sm transition-colors duration-200',
                  isActive
                    ? 'border-sidebar-border bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                )
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <p className="mt-auto text-[11px] leading-5 text-muted-foreground">
          AI 回答基于技术资料生成，对外发送前请核对型号与参数
        </p>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur md:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            {brand}
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors duration-200',
                    isActive
                      ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted',
                  )
                }
              >
                <item.icon className="size-3.5" />
                {item.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default Layout;
