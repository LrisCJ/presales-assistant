import { useState, useCallback, useRef } from 'react';
import type { Material, UploadProgress } from '@/types';
import { uploadFile } from '@/api';

interface MaterialUploaderProps {
  onUploaded: () => void;
}

const ACCEPTED_TYPES = '.pdf,.docx,.xlsx,.pptx,.md,.txt,.csv';

const MaterialUploader = ({ onUploaded }: MaterialUploaderProps) => {
  const [dragging, setDragging] = useState(false);
  const [progressList, setProgressList] = useState<UploadProgress[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      setProgressList(
        fileArray.map((file: File) => ({
          fileName: file.name,
          progress: 0,
          status: 'uploading' as const,
        })),
      );

      let hasUploaded = false;

      for (let i = 0; i < fileArray.length; i++) {
        const file = fileArray[i];
        try {
          const material: Material = await uploadFile(file, (progress: number) => {
            setProgressList((prev: UploadProgress[]) => {
              const next = [...prev];
              next[i] = { ...next[i], progress };
              return next;
            });
          });
          hasUploaded = true;
          if (material.status === 'failed') {
            // 文件已入库但解析失败：按失败展示，不当成成功
            setProgressList((prev: UploadProgress[]) => {
              const next = [...prev];
              next[i] = {
                ...next[i],
                progress: 100,
                status: 'error',
                error: material.errorMessage ?? '材料解析失败',
              };
              return next;
            });
            continue;
          }
          setProgressList((prev: UploadProgress[]) => {
            const next = [...prev];
            next[i] = { ...next[i], progress: 100, status: 'success' };
            return next;
          });
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : '上传失败';
          setProgressList((prev: UploadProgress[]) => {
            const next = [...prev];
            next[i] = { ...next[i], status: 'error', error: errorMsg };
            return next;
          });
        }
      }

      if (hasUploaded) {
        onUploaded();
      }

      window.setTimeout(() => {
        setProgressList([]);
      }, 3000);
    },
    [onUploaded],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      if (e.dataTransfer.files) {
        handleFiles(e.dataTransfer.files);
      }
    },
    [handleFiles],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFiles(e.target.files);
    }
    e.target.value = '';
  };

  return (
    <div>
      <div
        className={`uploader-zone ${dragging ? 'dragging' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="选择要上传的材料文件"
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
      >
        <div className="uploader-icon">📁</div>
        <div className="uploader-text">拖拽文件到此处，或点击选择文件</div>
        <div className="uploader-hint">
          支持 PDF、Word、Excel、PPT、Markdown、TXT、CSV 格式，可多文件上传
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_TYPES}
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
      </div>

      {progressList.length > 0 && (
        <div className="uploader-progress-list">
          {progressList.map((item: UploadProgress, idx: number) => (
            <div key={`${item.fileName}-${idx}`} className="upload-progress-item">
              <span style={{ flexShrink: 0 }}>
                {item.status === 'success' ? '✅' : item.status === 'error' ? '❌' : '⏳'}
              </span>
              <span
                style={{
                  flexShrink: 0,
                  maxWidth: 180,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={item.fileName}
              >
                {item.fileName}
              </span>
              <div className="upload-progress-bar">
                <div
                  className={`upload-progress-fill ${item.status}`}
                  style={{ width: `${item.status === 'error' ? 100 : item.progress}%` }}
                />
              </div>
              <span className="upload-progress-status">
                {item.status === 'success'
                  ? '完成'
                  : item.status === 'error'
                    ? (item.error ?? '失败')
                    : `${item.progress}%`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MaterialUploader;
