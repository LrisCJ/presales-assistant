import { useRef, useState } from 'react';
import type { ChangeEvent, FC } from 'react';
import { Sparkles, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { analyzeDocFiles } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import { DOC_ANALYZE_MAX_FILES } from '@shared/api.interface';
import type { AnalyzeDocResult } from '@shared/api.interface';

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.md,.markdown,.txt,.csv';

interface DocAutoFillProps {
  disabled?: boolean;
  onAnalyzed: (result: AnalyzeDocResult) => void;
}

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const DocAutoFill: FC<DocAutoFillProps> = ({ disabled, onAnalyzed }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');

  const analyzing = progress !== null;

  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked: File[] = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (picked.length === 0) return;

    setError('');
    setFiles((current: File[]) => {
      const merged: File[] = [...current];
      for (const file of picked) {
        if (merged.some((item: File) => item.name === file.name)) continue;
        merged.push(file);
      }
      if (merged.length > DOC_ANALYZE_MAX_FILES) {
        setError(`一次最多 ${DOC_ANALYZE_MAX_FILES} 份资料，多出的已忽略`);
      }
      return merged.slice(0, DOC_ANALYZE_MAX_FILES);
    });
  };

  const handleRemove = (name: string) => {
    setFiles((current: File[]) =>
      current.filter((file: File) => file.name !== name),
    );
  };

  const handleAnalyze = async () => {
    if (files.length === 0) {
      setError('请先选择资料文件');
      return;
    }

    setError('');
    setProgress(0);
    setStage('上传资料');
    try {
      const result = await analyzeDocFiles(
        files,
        (percent: number, label: string) => {
          setProgress(percent);
          setStage(label);
        },
      );
      onAnalyzed(result);
      toast.success('已按资料自动识别字段，请核对后保存');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, '资料分析失败，请稍后重试'));
    } finally {
      setProgress(null);
      setStage('');
    }
  };

  return (
    <div className="rounded-lg border border-dashed border-border bg-accent/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <Sparkles className="size-4 text-primary" />
            上传资料，自动识别字段
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            支持 PDF、Word、PPT、Excel、Markdown、TXT，一次最多{' '}
            {DOC_ANALYZE_MAX_FILES} 份；识别结果会填入下方表单，请核对后再保存。
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={handlePick}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || analyzing}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="size-4" />
            选择文件
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={disabled || analyzing || files.length === 0}
            onClick={handleAnalyze}
          >
            {analyzing ? '解析中…' : '开始分析'}
          </Button>
        </div>
      </div>

      {files.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {files.map((file: File) => (
            <li
              key={file.name}
              className="flex items-center justify-between gap-2 rounded-md bg-background/70 px-2.5 py-1.5"
            >
              <span className="min-w-0 truncate text-xs text-foreground">
                {file.name}
                <span className="tnum ml-2 text-muted-foreground">
                  {formatSize(file.size)}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`移除 ${file.name}`}
                disabled={analyzing}
                onClick={() => handleRemove(file.name)}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {analyzing ? (
        <div className="mt-3 space-y-1.5">
          <div className="h-1 w-full overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress ?? 0}%` }}
            />
          </div>
          <p className="tnum text-xs text-muted-foreground">
            {stage || '处理中'} {progress ?? 0}%
          </p>
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-xs text-destructive">{error}</p>
      ) : null}
    </div>
  );
};

export default DocAutoFill;
