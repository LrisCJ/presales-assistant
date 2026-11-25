const MODEL_EXT_PATTERN = /\.(stp|step|stl|iges|igs|3mf)(?=$|[?#])/i;
const ARCHIVE_EXT_PATTERN = /\.(7z|zip|rar)(?=$|[?#])/i;
const MODEL_TOKEN_PATTERN = /[a-z]{1,4}\d{3,4}/g;
const FAMILY_WORDS: string[] = [
  'mini',
  'super',
  'robotics',
  'industrial',
  'classic',
  'rugged',
  'server',
];

export interface ModelDocInput {
  title: string;
  url: string;
  kind: string;
}

export interface ModelLinkSelection {
  /** 单文件模型且型号与本产品一致，可直接给客户下载链接 */
  exact: ModelDocInput[];
  /** 单文件模型但型号粒度比产品更粗（如 J501 载板模型挂在 J5011 产品），给链接并提示以商详页为准 */
  family: ModelDocInput[];
  /** 压缩包或无法判定归属，只引导商详页 Documents 区 */
  browse: ModelDocInput[];
}

function extractTokens(value: string): string[] {
  return [...value.toLowerCase().matchAll(MODEL_TOKEN_PATTERN)].map(
    (match: RegExpMatchArray) => match[0],
  );
}

function extractFamilyWords(value: string): string[] {
  const lower: string = value.toLowerCase();
  return FAMILY_WORDS.filter((word: string) => lower.includes(word));
}

function isCoarser(fileToken: string, productToken: string): boolean {
  return fileToken !== productToken && productToken.startsWith(fileToken);
}

export function pickModelLinks(
  productName: string,
  documents: ModelDocInput[],
): ModelLinkSelection {
  const productTokens: Set<string> = new Set(extractTokens(productName));
  const productFamilies: string[] = extractFamilyWords(productName);
  const models: ModelDocInput[] = documents.filter(
    (doc: ModelDocInput) => doc.kind === 'model',
  );
  const exact: ModelDocInput[] = [];
  const family: ModelDocInput[] = [];
  const browse: ModelDocInput[] = [];

  for (const doc of models) {
    const isSingleFile: boolean =
      MODEL_EXT_PATTERN.test(doc.url) || MODEL_EXT_PATTERN.test(doc.title);
    const isArchive: boolean =
      ARCHIVE_EXT_PATTERN.test(doc.url) || ARCHIVE_EXT_PATTERN.test(doc.title);
    if (!isSingleFile || isArchive) {
      browse.push(doc);
      continue;
    }
    const fileText: string = `${doc.url} ${doc.title}`;
    const fileTokens: string[] = extractTokens(fileText);
    const sameModel: boolean =
      productTokens.size === 0 ||
      fileTokens.length === 0 ||
      fileTokens.some((token: string) => productTokens.has(token));
    if (sameModel) {
      exact.push(doc);
      continue;
    }
    const prefixRelated: boolean = fileTokens.some((token: string) =>
      [...productTokens].some((product: string) => isCoarser(token, product)),
    );
    const sharedFamily: boolean = extractFamilyWords(fileText).some(
      (word: string) => productFamilies.includes(word),
    );
    if (prefixRelated || sharedFamily) {
      family.push(doc);
    } else {
      browse.push(doc);
    }
  }

  return { exact, family, browse };
}
