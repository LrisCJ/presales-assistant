/** OSHW-Jetson-Series 载板开源资料：识别资料索取意图并渲染仓库文件链接 */

import {
  BOARD_FILE_CATEGORY_LABELS,
  type BoardFileCategory,
  type BoardRepoFile,
  isBoardFileCategory,
} from '@shared/api.interface';
import { normalizeMatchText } from '@shared/text-match';

const REPO_OWNER = 'Seeed-Studio';
const REPO_NAME = 'OSHW-Jetson-Series';
const REPO_BRANCH = 'main';

export const CARRIER_GROUP_DIRS: Record<string, string> = {
  computer: 'reComputer Jetson carrier board',
  server: 'reServer Jetson carrier board',
};

/** 客户索要图纸类文件的意图 */
const BOARD_FILE_INTENT_PATTERN =
  /原理图|电路图|schematic|电路设计|图纸|结构图|尺寸图|3d|step|stp|stl|模型|dxf|dwg|layout|brd|dsn|pcb|认证|证书|certificate|\bce\b|\bfcc\b|rohs|ukca|reach|datasheet|数据表|规格书|手册|manual|固件|firmware|开源|硬件设计|github|仓库|源文件|源码|下载链接|bsp|驱动|driver|sdk|引脚|pin\s*out|参考设计|reference design|二次开发|技术资料|开发资料/i;

export const detectBoardFileIntent = (question: string): boolean =>
  BOARD_FILE_INTENT_PATTERN.test(question);

/**
 * 从问题里抽取载板 / 型号 token（J401、A205、reComputer J4012 …）。
 * 客户常只写系列名（reComputer J401 载板）而不给 SKU，需要靠这些 token 去仓库与 SKU 目录里找。
 */
const BOARD_TOKEN_PATTERNS: RegExp[] = [
  /recomputer[\s-]+(?:industrial[\s-]+|robotics[\s-]+|mini[\s-]+|classic[\s-]+|super[\s-]+)?[a-z]\d{2,4}[a-z]?/gi,
  /\b[JA]\d{3,4}[A-Z]?\b/g,
];

export const extractBoardTokens = (question: string): string[] => {
  const tokens: string[] = [];
  BOARD_TOKEN_PATTERNS.forEach((pattern: RegExp) => {
    const found: string[] = question.match(pattern) ?? [];
    found.forEach((item: string) => {
      const token: string = item.trim();
      if (token.length > 0) tokens.push(token);
    });
  });
  return [...new Set<string>(tokens.map((t: string) => t.toUpperCase()))];
};

const encodePath = (path: string): string =>
  path
    .split('/')
    .map((segment: string) => encodeURIComponent(segment))
    .join('/');

export const boardFileUrl = (repoPath: string): string =>
  `https://github.com/${REPO_OWNER}/${REPO_NAME}/blob/${REPO_BRANCH}/${encodePath(repoPath)}`;

export const boardDownloadUrl = (repoPath: string): string =>
  `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/${encodePath(repoPath)}`;

export const boardDirUrl = (carrierGroup: string, board: string): string => {
  const groupDir: string = CARRIER_GROUP_DIRS[carrierGroup] ?? '';
  const path: string =
    groupDir.length > 0 ? `${groupDir}/${board}` : board;
  return `https://github.com/${REPO_OWNER}/${REPO_NAME}/tree/${REPO_BRANCH}/${encodePath(path)}`;
};

const RENDER_ORDER: BoardFileCategory[] = [
  'schematic',
  '3d',
  'layout',
  'mechanical',
  'datasheet',
  'manual',
  'certificate',
  'readme',
  'other',
];

const PER_CATEGORY_LIMIT = 5;
const CERTIFICATE_LIMIT = 8;
const TOTAL_LIMIT = 26;

/** 客户最常问的几类文件，概览里逐类给出有无 */
const SUMMARY_CATEGORIES: BoardFileCategory[] = [
  'schematic',
  'layout',
  '3d',
  'mechanical',
  'datasheet',
  'manual',
];

export interface BoardLibrarySection {
  board: string;
  carrierGroup: string;
  files: BoardRepoFile[];
  /** 与当前产品 SKU 一致的文件（认证、数据表按 SKU 命名） */
  matchedSkus: string[];
}

export interface BoardLibraryProductRef {
  sku: string;
  productName: string;
}

const renderFileLine = (file: BoardRepoFile): string =>
  `[${file.fileName}](${file.url})`;

export const renderBoardLibraryContext = (
  sections: BoardLibrarySection[],
  products: BoardLibraryProductRef[],
): string => {
  if (sections.length === 0) return '';
  const lines: string[] = [
    '【载板开源资料（GitHub OSHW-Jetson-Series 仓库）】',
  ];
  if (products.length > 0) {
    const labels: string[] = products.map(
      (item: BoardLibraryProductRef) =>
        `${item.productName}（SKU ${item.sku}）`,
    );
    lines.push(`当前设备：${labels.join('；')}`);
  }
  const primary: BoardLibrarySection = sections[0];
  lines.push(`对应载板：${primary.board}`);

  let emitted = 0;
  let truncated = false;
  RENDER_ORDER.forEach((category: BoardFileCategory) => {
    const inCategory: BoardRepoFile[] = primary.files.filter(
      (file: BoardRepoFile) => file.category === category,
    );
    if (inCategory.length === 0) return;
    const isSkuScoped: boolean =
      category === 'certificate' || category === 'datasheet';
    const boardToken: string = normalizeMatchText(
      extractBoardTokens(primary.board)[0] ?? primary.board,
    );
    const picked: BoardRepoFile[] =
      isSkuScoped && primary.matchedSkus.length > 0
        ? inCategory.filter(
            (file: BoardRepoFile) =>
              file.sku !== null && primary.matchedSkus.includes(file.sku),
          )
        : isSkuScoped
          ? inCategory
              .filter((file: BoardRepoFile) => file.sku === null)
              .sort((left: BoardRepoFile, right: BoardRepoFile) => {
                const leftHit: boolean = normalizeMatchText(
                  left.fileName,
                ).includes(boardToken);
                const rightHit: boolean = normalizeMatchText(
                  right.fileName,
                ).includes(boardToken);
                if (leftHit === rightHit) return 0;
                return leftHit ? -1 : 1;
              })
          : inCategory;
    const label: string = BOARD_FILE_CATEGORY_LABELS[category];
    if (picked.length === 0) {
      const reason: string =
        isSkuScoped && primary.matchedSkus.length === 0
          ? `未确认 SKU，载板目录里共 ${inCategory.length} 份按 SKU 命名，需确认 SKU 后对照`
          : `当前 SKU 无专属文件，载板目录里共 ${inCategory.length} 份（见载板目录链接）`;
      lines.push(`- ${label}：${reason}`);
      return;
    }
    const limit: number =
      category === 'certificate' ? CERTIFICATE_LIMIT : PER_CATEGORY_LIMIT;
    picked.slice(0, limit).forEach((file: BoardRepoFile) => {
      if (emitted >= TOTAL_LIMIT) {
        truncated = true;
        return;
      }
      emitted += 1;
      lines.push(`- ${label}：${renderFileLine(file)}`);
    });
    if (picked.length > limit) {
      truncated = true;
    }
  });

  if (truncated) {
    lines.push(
      `- 更多文件（本载板共 ${primary.files.length} 份）：${boardDirUrl(primary.carrierGroup, primary.board)}`,
    );
  }
  sections.slice(1).forEach((section: BoardLibrarySection) => {
    lines.push(
      `- 其它相关载板目录：${section.board}（${boardDirUrl(section.carrierGroup, section.board)}）`,
    );
  });

  lines.push('各载板仓库文件概览（“无”即该载板仓库里没有这类文件，必须如实告知客户）：');
  sections.forEach((section: BoardLibrarySection) => {
    const summary: string[] = SUMMARY_CATEGORIES.map(
      (category: BoardFileCategory) => {
        const count: number = section.files.filter(
          (file: BoardRepoFile) => file.category === category,
        ).length;
        const label: string = BOARD_FILE_CATEGORY_LABELS[category];
        return `${label} ${count > 0 ? count : '无'}`;
      },
    );
    lines.push(`- ${section.board}：${summary.join(' / ')}`);
  });

  lines.push(
    '回答要求：',
    '1. 客户索要原理图 / 3D 模型 / 结构图 / PCB 文件 / 认证 / 数据表 / 手册时，直接给出上面清单里的文件名和 Markdown 链接，文件名照抄，不得编造或改写链接',
    '2. 清单里没有的类型，说明「该载板仓库没有这类文件」并给载板目录链接，不要说稍后提供；固件镜像不在对外清单里，客户问固件时按【出厂固件】回答',
    '3. .DSN / .BRD 是 Cadence Allegro 源文件，客户只是看图时给 PDF，明确要改板才给源文件',
    '4. 认证与数据表按 SKU 归档，客户问认证时先确认 SKU 再给对应文件；当前 SKU 没有的，说明可参考载板目录里同系列的认证文件',
    '5. 这些文件来自 Seeed 开源硬件仓库（Apache-2.0 许可），可以把链接直接发给客户',
  );
  return lines.join('\n');
};

export const normalizeBoardCategory = (dirName: string): BoardFileCategory => {
  const key: string = dirName.trim().toLowerCase();
  if (key === '3d model' || key === '3d') return '3d';
  if (key === 'schematic') return 'schematic';
  if (key === 'layout') return 'layout';
  if (key === 'datasheet') return 'datasheet';
  if (key === 'mechanical') return 'mechanical';
  if (key === 'manual') return 'manual';
  if (key === 'certificate') return 'certificate';
  if (key === 'firmware') return 'firmware';
  return isBoardFileCategory(key) ? key : 'other';
};
