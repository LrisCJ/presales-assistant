import { BadRequestException, Injectable, Logger } from '@nestjs/common';

const GITHUB_TIMEOUT_MS = 15000;

export interface GitHubReadResult {
  title: string;
  text: string;
}

interface GitHubRepoResponse {
  description?: string | null;
  full_name?: string;
  default_branch?: string;
}

interface ParsedRepo {
  owner: string;
  repo: string;
}

@Injectable()
export class GitHubReaderService {
  private readonly logger = new Logger(GitHubReaderService.name);

  async read(url: string, preferredTitle?: string): Promise<GitHubReadResult> {
    const { owner, repo } = this.parseRepo(url);

    const [description, readme] = await Promise.all([
      this.fetchDescription(owner, repo),
      this.fetchReadme(owner, repo),
    ]);

    const parts: string[] = [`# ${owner}/${repo}`];
    if (description) parts.push(description);
    if (readme) parts.push(`## README\n${readme}`);

    if (!readme && !description) {
      throw new Error(`未能读取 ${owner}/${repo} 的内容，请确认仓库是否公开可访问`);
    }

    return {
      title: preferredTitle?.trim() || `${owner}/${repo}`,
      text: parts.join('\n\n'),
    };
  }

  parseRepo(url: string): ParsedRepo {
    const match = /github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(url);
    if (!match) {
      throw new BadRequestException('请输入有效的 GitHub 仓库链接，例如 https://github.com/org/repo');
    }

    return {
      owner: match[1],
      repo: match[2].replace(/\.git$/i, ''),
    };
  }

  private buildHeaders(accept: string): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: accept,
      'User-Agent': 'PresalesRAGAssistant/1.0',
    };
    const token = process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  private async fetchReadme(owner: string, repo: string): Promise<string> {
    try {
      const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
        headers: this.buildHeaders('application/vnd.github.raw'),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });

      if (response.status === 404) return '';
      if (!response.ok) {
        throw new Error(`GitHub API ${response.status}`);
      }

      return (await response.text()).trim();
    } catch (error) {
      this.logger.warn(
        `fetch readme failed: ${owner}/${repo}`,
        error instanceof Error ? error.message : String(error),
      );
      return '';
    }
  }

  private async fetchDescription(owner: string, repo: string): Promise<string> {
    try {
      const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: this.buildHeaders('application/vnd.github+json'),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });

      if (!response.ok) return '';

      const data = (await response.json()) as GitHubRepoResponse;
      return (data.description ?? '').trim();
    } catch (error) {
      this.logger.warn(
        `fetch repo metadata failed: ${owner}/${repo}`,
        error instanceof Error ? error.message : String(error),
      );
      return '';
    }
  }
}
