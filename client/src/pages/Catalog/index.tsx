import { NavLink, Outlet } from 'react-router-dom';

import { cn } from '@/lib/utils';

const TABS: { to: string; label: string }[] = [
  { to: 'sku', label: 'SKU 产品' },
  { to: 'models', label: '型号关系' },
  { to: 'params', label: '参数对比' },
  { to: 'audit', label: '对账与补充' },
];

const CatalogLayout = () => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="scale-rule text-sm font-semibold text-foreground">
          产品中心
        </span>
        <nav className="flex flex-wrap gap-1" aria-label="产品中心分区">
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
      </div>

      <Outlet />
    </div>
  );
};

export default CatalogLayout;
