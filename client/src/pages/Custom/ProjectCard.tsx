import type { FC } from 'react';
import dayjs from 'dayjs';

import { cn } from '@/lib/utils';
import type { CustomProjectSummary } from '@shared/api.interface';

import ProjectStatusBadge from './ProjectStatusBadge';

const formatDate = (value: string): string => {
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD') : '—';
};

interface ProjectCardProps {
  project: CustomProjectSummary;
  selected: boolean;
  onSelect: (id: string) => void;
}

const ProjectCard: FC<ProjectCardProps> = ({ project, selected, onSelect }) => {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`查看项目 ${project.title}`}
      onClick={() => onSelect(project.id)}
      className={cn(
        'rise block w-full rounded-lg border border-border bg-card p-5 text-left transition-colors duration-200 hover:border-primary hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        selected && 'border-l-4 border-l-primary bg-accent/50',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ProjectStatusBadge status={project.status} />
        <span className="tnum text-[11px] text-muted-foreground">
          {project.itemCount} 个条目
        </span>
        <span className="tnum text-[11px] text-muted-foreground">
          更新于 {formatDate(project.updatedAt)}
        </span>
      </div>

      <div className="mt-2 min-w-0 space-y-1">
        <h3 className="truncate text-[15px] font-medium text-foreground">
          {project.title}
        </h3>
        <p className="truncate text-xs text-muted-foreground">
          {project.customer ? project.customer : '未填写客户'}
        </p>
      </div>

      <p className="mt-2 line-clamp-2 text-xs leading-5 break-words text-muted-foreground">
        {project.requirement}
      </p>

      {project.tags.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {project.tags.map((tag: string, index: number) => (
            <li
              key={`${project.id}-tag-${index}`}
              className="max-w-full truncate rounded-full bg-accent px-2 py-0.5 text-[11px] text-accent-foreground"
            >
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
    </button>
  );
};

export default ProjectCard;
