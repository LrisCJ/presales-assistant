import { useState, useCallback } from 'react';
import { submitGitHub, submitLink } from '@/api';

interface LinkInputFormProps {
  onSubmitted: () => void;
}

type FormTab = 'web_link' | 'github';

const LinkInputForm = ({ onSubmitted }: LinkInputFormProps) => {
  const [tab, setTab] = useState<FormTab>('web_link');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = useCallback(async () => {
    const trimmedUrl = url.trim();
    const trimmedTitle = title.trim();
    if (!trimmedUrl) {
      setError('请输入 URL');
      return;
    }
    if (!trimmedTitle) {
      setError('请输入标题');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (tab === 'web_link') {
        await submitLink(trimmedUrl, trimmedTitle);
        setSuccess('网页链接已成功提交');
      } else {
        await submitGitHub(trimmedUrl, trimmedTitle);
        setSuccess('GitHub 仓库已成功提交');
      }
      setUrl('');
      setTitle('');
      onSubmitted();
      window.setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败');
    } finally {
      setLoading(false);
    }
  }, [url, title, tab, onSubmitted]);

  const handleTabChange = (newTab: FormTab) => {
    setTab(newTab);
    setError(null);
    setSuccess(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="link-form">
      <div className="link-form-tabs">
        <button
          type="button"
          className={`link-form-tab ${tab === 'web_link' ? 'active' : ''}`}
          onClick={() => handleTabChange('web_link')}
        >
          🌐 网页链接
        </button>
        <button
          type="button"
          className={`link-form-tab ${tab === 'github' ? 'active' : ''}`}
          onClick={() => handleTabChange('github')}
        >
          🐙 GitHub 仓库
        </button>
      </div>

      {error && (
        <div className="error-banner">
          <span>⚠</span>
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          className="error-banner"
          style={{
            background: 'var(--app-color-success-bg)',
            color: '#166534',
            borderColor: 'rgba(34, 197, 94, 0.3)',
          }}
        >
          <span>✓</span>
          <span>{success}</span>
        </div>
      )}

      <div className="link-form-fields">
        <div className="link-form-field">
          <label className="link-form-label" htmlFor="material-link-url">
            URL
          </label>
          <input
            id="material-link-url"
            className="input"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              tab === 'web_link'
                ? 'https://example.com/article'
                : 'https://github.com/org/repo'
            }
            disabled={loading}
          />
        </div>
        <div className="link-form-field">
          <label className="link-form-label" htmlFor="material-link-title">
            标题
          </label>
          <input
            id="material-link-title"
            className="input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={tab === 'web_link' ? '网页标题' : '仓库名称'}
            disabled={loading}
          />
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={loading || !url.trim() || !title.trim()}
        >
          {loading ? '提交中…' : '提交'}
        </button>
      </div>
    </div>
  );
};

export default LinkInputForm;
