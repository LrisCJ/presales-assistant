import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, like } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import {
  productMatrixCell,
  productMatrixModel,
  productMatrixParam,
} from '@server/database/schema';
import {
  isMatrixTableKey,
  MATRIX_TABLE_LABELS,
  type MatrixCell,
  type MatrixModel,
  type MatrixModelVariant,
  type MatrixParamKey,
  type MatrixQuery,
  type MatrixTableData,
  type MatrixTableKey,
} from '@shared/api.interface';
import { normalizeMatchText } from '@shared/text-match';

const MAX_MODELS = 200;
const MAX_PARAM_KEYS = 400;
const MAX_CELLS = 4000;

const CONTEXT_MODEL_LIMIT = 2;
const CONTEXT_PARAM_LIMIT = 40;
const CONTEXT_CHAR_LIMIT = 4200;
const CONTEXT_MISSING = '表中未标注（视为不具备该接口或功能）';

const CATALOG_CHAR_LIMIT = 9000;
const CATALOG_VALUE_LIMIT = 26;

interface CatalogSlot {
  label: string;
  pattern: RegExp;
  explicitNone: boolean;
  maxValues: number;
  perKey: boolean;
}

const CATALOG_SLOTS: CatalogSlot[] = [
  {
    label: '搭配模组',
    pattern: /搭配模组/,
    explicitNone: false,
    maxValues: 1,
    perKey: false,
  },
  {
    label: 'Wi-Fi/蓝牙',
    pattern: /wi-?fi|无线|蓝牙/i,
    explicitNone: true,
    maxValues: 1,
    perKey: false,
  },
  {
    label: '蜂窝',
    pattern: /lte|4g|5g/i,
    explicitNone: true,
    maxValues: 2,
    perKey: true,
  },
  {
    label: '以太网',
    pattern: /ethernet|网口/i,
    explicitNone: true,
    maxValues: 1,
    perKey: false,
  },
  {
    label: 'USB',
    pattern: /usb/i,
    explicitNone: false,
    maxValues: 2,
    perKey: false,
  },
  {
    label: '扩展接口',
    pattern: /\bcan\b|rs-?485|rs-?232|csi|gpio/i,
    explicitNone: false,
    maxValues: 2,
    perKey: false,
  },
];

const CATALOG_TABLE_PATTERN = /载板|carrier|模组|module|som/i;

/** 客户常按 Jetson 模组名问整机（如「Orin Nano Super 系列整机」），按整机表「搭配模组」列匹配 */
const MODULE_NEEDLES: { pattern: RegExp; needle: string }[] = [
  { pattern: /orin\s*nano/i, needle: 'orin nano' },
  { pattern: /orin\s*nx/i, needle: 'orin nx' },
  { pattern: /agx\s*orin|orin\s*agx/i, needle: 'agx orin' },
  { pattern: /xavier\s*nx/i, needle: 'xavier nx' },
];

const SERIES_WORD_PATTERN = /\b(super|industrial|classic|mini)\b/i;

interface MatrixModelRow {
  productKey: string;
  tableKey: string;
  model: string;
  skus: string[] | null;
  variants: unknown;
  sortOrder: number;
}

interface GroupIntent {
  question: RegExp;
  group: RegExp;
}

const GROUP_INTENTS: GroupIntent[] = [
  {
    question:
      /wifi|wi-fi|无线|蓝牙|bluetooth|\b4g\b|lte|\b5g\b|sim|以太|网口|ethernet|poe|蜂窝|联网|网络/i,
    group: /network/i,
  },
  {
    question:
      /usb|hdmi|\bcan\b|rs-?485|rs-?232|uart|i2c|spi|mipi|csi|gpio|信号|控制|继电器|扩展板|转接|音频|麦克|耳机|显示|接口|按键|\bled\b|风扇|天线|扩展槽/i,
    group: /interface/i,
  },
  {
    question: /ssd|存储|内存|emmc|sd\s?card|硬盘|nvme|容量/i,
    group: /storage/i,
  },
  {
    question: /供电|电源|电压|电流|功耗|适配器|布线/i,
    group: /power/i,
  },
];

interface MatrixContextInput {
  question: string;
  modelNames: string[];
  skus: string[];
}

@Injectable()
export class ParamMatrixService {
  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
  ) {}

  async getTable(query: MatrixQuery): Promise<MatrixTableData> {
    const tableKey: MatrixTableKey =
      query.tableKey && isMatrixTableKey(query.tableKey)
        ? query.tableKey
        : 'whole';
    const keyword = normalizeMatchText(query.keyword?.trim() ?? '');

    const [modelRows, paramRows, cellRows] = await Promise.all([
      this.db
        .select({
          productKey: productMatrixModel.productKey,
          tableKey: productMatrixModel.tableKey,
          series: productMatrixModel.series,
          model: productMatrixModel.model,
          skus: productMatrixModel.skus,
          variants: productMatrixModel.variants,
          sortOrder: productMatrixModel.sortOrder,
        })
        .from(productMatrixModel)
        .where(eq(productMatrixModel.tableKey, tableKey))
        .orderBy(asc(productMatrixModel.sortOrder))
        .limit(MAX_MODELS),
      this.db
        .select({
          groupName: productMatrixParam.groupName,
          paramName: productMatrixParam.paramName,
          sortOrder: productMatrixParam.sortOrder,
        })
        .from(productMatrixParam)
        .where(eq(productMatrixParam.tableKey, tableKey))
        .orderBy(asc(productMatrixParam.sortOrder))
        .limit(MAX_PARAM_KEYS),
      this.db
        .select({
          productKey: productMatrixCell.productKey,
          groupName: productMatrixCell.groupName,
          paramName: productMatrixCell.paramName,
          value: productMatrixCell.value,
        })
        .from(productMatrixCell)
        .where(eq(productMatrixCell.tableKey, tableKey))
        .limit(MAX_CELLS),
    ]);

    let models: MatrixModel[] = modelRows.map((row) => ({
      productKey: row.productKey,
      tableKey,
      series: row.series,
      model: row.model,
      skus: row.skus ?? [],
      variants: this.readVariants(row.variants),
      sortOrder: row.sortOrder,
    }));
    let paramKeys: MatrixParamKey[] = paramRows.map((row) => ({
      groupName: row.groupName,
      paramName: row.paramName,
      sortOrder: row.sortOrder,
    }));

    if (keyword.length > 0) {
      const modelHits: MatrixModel[] = models.filter((item: MatrixModel) =>
        this.matchKeyword(item, keyword),
      );
      const paramHits: MatrixParamKey[] = paramKeys.filter(
        (item: MatrixParamKey) =>
          normalizeMatchText(`${item.groupName} ${item.paramName}`).includes(
            keyword,
          ) || normalizeMatchText(item.paramName).includes(keyword),
      );
      if (modelHits.length === 0 && paramHits.length === 0) {
        return { tableKey, models: [], paramKeys: [], cells: [] };
      }
      models = modelHits.length > 0 ? modelHits : models;
      paramKeys = paramHits.length > 0 ? paramHits : paramKeys;
    }

    const productKeys: Set<string> = new Set(
      models.map((item: MatrixModel) => item.productKey),
    );
    const paramSet: Set<string> = new Set(
      paramKeys.map(
        (item: MatrixParamKey) => `${item.groupName}\u0000${item.paramName}`,
      ),
    );
    const cells: MatrixCell[] = cellRows
      .filter(
        (row) =>
          productKeys.has(row.productKey) &&
          paramSet.has(`${row.groupName}\u0000${row.paramName}`),
      )
      .map((row) => ({
        productKey: row.productKey,
        groupName: row.groupName,
        paramName: row.paramName,
        value: row.value,
      }));

    return { tableKey, models, paramKeys, cells };
  }

  /**
   * 客户问「有没有 WiFi / 能不能 4G」这类问题时，把对应型号的参数组整组列出：
   * 有值的写值，没值的显式写「不具备」，否则 AI 无法回答「没有」。
   */
  async buildContext(input: MatrixContextInput): Promise<string> {
    const needles: string[] = this.buildNeedles(input);
    if (needles.length === 0 && input.skus.length === 0) return '';

    const modelRows = await this.db
      .select({
        productKey: productMatrixModel.productKey,
        tableKey: productMatrixModel.tableKey,
        model: productMatrixModel.model,
        skus: productMatrixModel.skus,
        variants: productMatrixModel.variants,
        sortOrder: productMatrixModel.sortOrder,
      })
      .from(productMatrixModel)
      .orderBy(asc(productMatrixModel.sortOrder))
      .limit(MAX_MODELS);

    const skuSet: Set<string> = new Set(
      input.skus.map((sku: string) => sku.trim()).filter(Boolean),
    );
    const hits = modelRows.filter((row) => {
      const variants: MatrixModelVariant[] = this.readVariants(row.variants);
      if (
        variants.some(
          (variant: MatrixModelVariant) =>
            variant.sku.length > 0 && skuSet.has(variant.sku),
        )
      ) {
        return true;
      }
      return variants.some((variant: MatrixModelVariant) =>
        needles.some((needle: string) =>
          normalizeMatchText(variant.name).includes(needle),
        ),
      );
    });

    const moduleHits: MatrixModelRow[] = await this.matchByModule(
      input.question,
      modelRows,
    );
    const hasModelToken: boolean =
      (input.question.match(/[A-Za-z]{1,5}\d{2,4}[A-Za-z]?/g) ?? []).length > 0;

    const effectiveHits: MatrixModelRow[] =
      moduleHits.length > 0 && (!hasModelToken || hits.length === 0)
        ? moduleHits
        : hits;
    if (effectiveHits.length === 0) return '';

    const tableKey: MatrixTableKey = isMatrixTableKey(effectiveHits[0].tableKey)
      ? effectiveHits[0].tableKey
      : 'whole';
    const picked = effectiveHits
      .filter((row) => row.tableKey === tableKey)
      .slice(0, CONTEXT_MODEL_LIMIT);

    const paramRows = await this.db
      .select({
        groupName: productMatrixParam.groupName,
        paramName: productMatrixParam.paramName,
        sortOrder: productMatrixParam.sortOrder,
      })
      .from(productMatrixParam)
      .where(eq(productMatrixParam.tableKey, tableKey))
      .orderBy(asc(productMatrixParam.sortOrder))
      .limit(MAX_PARAM_KEYS);
    const paramKeys: MatrixParamKey[] = paramRows.map((row) => ({
      groupName: row.groupName,
      paramName: row.paramName,
      sortOrder: row.sortOrder,
    }));

    const groups: string[] = this.pickGroups(paramKeys, input.question);
    const targetKeys: MatrixParamKey[] = paramKeys.filter(
      (item: MatrixParamKey) => groups.includes(item.groupName),
    );
    if (targetKeys.length === 0) return '';

    const cellRows = await this.db
      .select({
        productKey: productMatrixCell.productKey,
        groupName: productMatrixCell.groupName,
        paramName: productMatrixCell.paramName,
        value: productMatrixCell.value,
      })
      .from(productMatrixCell)
      .where(
        inArray(
          productMatrixCell.productKey,
          picked.map((row) => row.productKey),
        ),
      );

    const valueMap: Map<string, string> = new Map();
    cellRows.forEach((row) => {
      valueMap.set(`${row.productKey}\u0000${row.groupName}\u0000${row.paramName}`, row.value);
    });

    return this.renderContext(tableKey, picked, targetKeys, valueMap);
  }

  /**
   * 方案 / 选型场景：把参数对比表的产品列整理成候选目录。
   * 资料库只覆盖少量型号，推荐候选需要以参数对比表为基准。
   */
  async buildCatalogContext(question: string): Promise<string> {
    const tableKey: MatrixTableKey = /载板|carrier/i.test(question)
      ? 'board'
      : /模组|module|\bsom\b/i.test(question)
        ? 'module'
        : 'whole';

    const [modelRows, paramRows, cellRows] = await Promise.all([
      this.db
        .select({
          productKey: productMatrixModel.productKey,
          model: productMatrixModel.model,
          skus: productMatrixModel.skus,
          variants: productMatrixModel.variants,
          sortOrder: productMatrixModel.sortOrder,
        })
        .from(productMatrixModel)
        .where(eq(productMatrixModel.tableKey, tableKey))
        .orderBy(asc(productMatrixModel.sortOrder))
        .limit(MAX_MODELS),
      this.db
        .select({
          groupName: productMatrixParam.groupName,
          paramName: productMatrixParam.paramName,
          sortOrder: productMatrixParam.sortOrder,
        })
        .from(productMatrixParam)
        .where(eq(productMatrixParam.tableKey, tableKey))
        .orderBy(asc(productMatrixParam.sortOrder))
        .limit(MAX_PARAM_KEYS),
      this.db
        .select({
          productKey: productMatrixCell.productKey,
          groupName: productMatrixCell.groupName,
          paramName: productMatrixCell.paramName,
          value: productMatrixCell.value,
        })
        .from(productMatrixCell)
        .where(eq(productMatrixCell.tableKey, tableKey))
        .limit(MAX_CELLS),
    ]);

    if (modelRows.length === 0) return '';

    const valueMap: Map<string, string> = new Map();
    cellRows.forEach((row) => {
      valueMap.set(
        `${row.productKey}\u0000${row.groupName}\u0000${row.paramName}`,
        row.value,
      );
    });
    const paramKeys: MatrixParamKey[] = paramRows.map((row) => ({
      groupName: row.groupName,
      paramName: row.paramName,
      sortOrder: row.sortOrder,
    }));

    const lines: string[] = modelRows.map((row) => {
      const variants: MatrixModelVariant[] = this.readVariants(row.variants);
      const names: string[] = variants
        .map((variant: MatrixModelVariant) => variant.name)
        .filter((name: string) => name.length > 0)
        .slice(0, 3);
      const skus: string[] = (row.skus ?? []).slice(0, 4);
      const label = names.length > 0 ? names.join(' / ') : row.model;
      const skuText =
        skus.length > 0 ? `（SKU ${skus.join('、')}）` : '';

      const parts: string[] = [];
      CATALOG_SLOTS.forEach((slot: CatalogSlot) => {
        const matched: MatrixParamKey[] = paramKeys.filter(
          (key: MatrixParamKey) =>
            slot.pattern.test(key.paramName) || slot.pattern.test(key.groupName),
        );
        if (matched.length === 0) return;
        const entries = matched.map((key: MatrixParamKey) => ({
          key,
          value: (
            valueMap.get(
              `${row.productKey}\u0000${key.groupName}\u0000${key.paramName}`,
            ) ?? ''
          ).trim(),
        }));
        const present = entries.filter((entry) => entry.value.length > 0);
        if (present.length === 0) {
          if (slot.explicitNone) parts.push(`${slot.label}：无`);
          return;
        }
        if (slot.perKey) {
          parts.push(
            `${slot.label}：${entries
              .map(
                (entry) =>
                  `${entry.key.paramName}=${entry.value.length > 0 ? this.truncateValue(entry.value) : '无'}`,
              )
              .join('；')}`,
          );
          return;
        }
        parts.push(
          `${slot.label}：${present
            .slice(0, slot.maxValues)
            .map((entry) => this.truncateValue(entry.value))
            .join('；')}`,
        );
      });

      return `- ${label}${skuText}｜${parts.join('｜')}`;
    });

    const header =
      `【可选产品目录（参数对比表·${MATRIX_TABLE_LABELS[tableKey]}表）】` +
      `本团队在售型号及其关键能力，共 ${lines.length} 个产品系列；` +
      '该表是产品能力的权威依据，表中未标注的能力即不具备。' +
      '推荐、选型、方案类问题优先从本目录选候选，再用【产品技术资料】补充细节、链接与商详信息；' +
      '目录里没有的细节不得编造。\n';

    const collected: string[] = [];
    let used: number = header.length;
    for (const line of lines) {
      if (used + line.length + 1 > CATALOG_CHAR_LIMIT) break;
      collected.push(line);
      used += line.length + 1;
    }
    const dropped: number = lines.length - collected.length;
    const tail: string =
      dropped > 0
        ? `\n（因上下文长度限制省略了 ${dropped} 个系列，可缩小到具体型号再问）`
        : '';

    return header + collected.join('\n') + tail;
  }

  private truncateValue(value: string): string {
    return value.length > CATALOG_VALUE_LIMIT
      ? `${value.slice(0, CATALOG_VALUE_LIMIT)}…`
      : value;
  }

  private renderContext(
    tableKey: MatrixTableKey,
    picked: { productKey: string; model: string; skus: string[] | null; variants: unknown }[],
    targetKeys: MatrixParamKey[],
    valueMap: Map<string, string>,
  ): string {
    const blocks: string[] = [];
    for (const row of picked) {
      const variants: MatrixModelVariant[] = this.readVariants(row.variants);
      const names: string[] = Array.from(
        new Set(
          variants
            .map((variant: MatrixModelVariant) => variant.name)
            .filter((name: string) => name.length > 0),
        ),
      ).slice(0, 4);
      const skus: string[] = (row.skus ?? []).slice(0, 6);
      const header = [
        `【参数对比·${MATRIX_TABLE_LABELS[tableKey]}表】`,
        names.length > 0 ? names.join(' / ') : row.model,
        skus.length > 0 ? `（SKU ${skus.join('、')}）` : '',
        '；表内未标注的参数一律视为该型号不具备该接口或功能，客户问到时必须明确回答「没有」，不得推测。',
      ]
        .filter((part: string) => part.length > 0)
        .join('');

      const lines: string[] = targetKeys
        .slice(0, CONTEXT_PARAM_LIMIT)
        .map((key: MatrixParamKey) => {
          const label =
            key.groupName.length > 0
              ? `${key.groupName} / ${key.paramName}`
              : key.paramName;
          const value = valueMap.get(
            `${row.productKey}\u0000${key.groupName}\u0000${key.paramName}`,
          );
          return `- ${label}：${value && value.trim().length > 0 ? value : CONTEXT_MISSING}`;
        });

      blocks.push([header, ...lines].join('\n'));
    }
    return blocks.join('\n\n').slice(0, CONTEXT_CHAR_LIMIT);
  }

  private pickGroups(
    paramKeys: MatrixParamKey[],
    question: string,
  ): string[] {
    const groups: string[] = Array.from(
      new Set(paramKeys.map((item: MatrixParamKey) => item.groupName)),
    );
    const wanted: RegExp[] = GROUP_INTENTS.filter((intent: GroupIntent) =>
      intent.question.test(question),
    ).map((intent: GroupIntent) => intent.group);
    const matched: string[] = groups.filter((group: string) =>
      wanted.some((pattern: RegExp) => pattern.test(group)),
    );
    if (matched.length > 0) return matched;
    const fallback: string[] = groups.filter((group: string) =>
      /network|interface/i.test(group),
    );
    return fallback.length > 0 ? fallback : groups.slice(0, 2);
  }

  /**
   * 客户按 Jetson 模组名或产品系列词问整机（「Orin Nano Super 系列整机」）：
   * 用整机表「搭配模组」列与型号名匹配产品列，否则上下文里根本没有这些产品。
   */
  private async matchByModule(
    question: string,
    modelRows: MatrixModelRow[],
  ): Promise<MatrixModelRow[]> {
    const moduleNeedles: string[] = MODULE_NEEDLES.filter(
      (item) => item.pattern.test(question),
    ).map((item) => normalizeMatchText(item.needle));
    const seriesMatch = question.match(SERIES_WORD_PATTERN);
    const seriesWord: string = seriesMatch
      ? normalizeMatchText(seriesMatch[1])
      : '';
    if (moduleNeedles.length === 0 && seriesWord.length === 0) return [];

    const isSeriesHit = (row: MatrixModelRow): boolean =>
      seriesWord.length > 0 &&
      (normalizeMatchText(row.model).includes(seriesWord) ||
        this.readVariants(row.variants).some((variant: MatrixModelVariant) =>
          normalizeMatchText(variant.name).includes(seriesWord),
        ));
    const filterSeries = (rows: MatrixModelRow[]): MatrixModelRow[] =>
      seriesWord.length > 0 ? rows.filter(isSeriesHit) : rows;

    if (moduleNeedles.length === 0) {
      return filterSeries(modelRows.filter((row) => row.tableKey === 'whole'));
    }

    const moduleCells: { productKey: string; value: string }[] = await this.db
      .select({
        productKey: productMatrixCell.productKey,
        value: productMatrixCell.value,
      })
      .from(productMatrixCell)
      .where(
        and(
          eq(productMatrixCell.tableKey, 'whole'),
          like(productMatrixCell.paramName, '%搭配模组%'),
        ),
      );
    const moduleKeys: Set<string> = new Set(
      moduleCells
        .filter((cell) =>
          moduleNeedles.some((needle: string) =>
            normalizeMatchText(cell.value).includes(needle),
          ),
        )
        .map((cell) => cell.productKey),
    );
    if (moduleKeys.size === 0) return [];

    const matched: MatrixModelRow[] = filterSeries(
      modelRows.filter(
        (row) => row.tableKey === 'whole' && moduleKeys.has(row.productKey),
      ),
    );
    return this.orderByQuestionFavor(matched, question);
  }

  /**
   * 同一模组会对应多款整机（经典 / Robotics GMSL / 官方套件），按问题线索排序，
   * 避免客户问「AGX Orin 64G 套件」时把 Robotics GMSL 机型当作默认答案。
   */
  private orderByQuestionFavor(
    rows: MatrixModelRow[],
    question: string,
  ): MatrixModelRow[] {
    const hasGmsl: boolean = /gmsl/i.test(question);
    const wantsKit: boolean = /套件|dev kit|开发套件|官方/i.test(question);
    const rank = (row: MatrixModelRow): number => {
      const name: string = normalizeMatchText(row.model);
      let score = 0;
      if (!hasGmsl && name.includes('gmsl')) score += 4;
      if (wantsKit && /devkit|bundle|classic/.test(name)) score -= 3;
      return score;
    };
    return rows
      .map((row: MatrixModelRow) => ({ row, score: rank(row) }))
      .sort(
        (
          left: { row: MatrixModelRow; score: number },
          right: { row: MatrixModelRow; score: number },
        ) => left.score - right.score,
      )
      .map((entry: { row: MatrixModelRow }) => entry.row);
  }

  private matchKeyword(model: MatrixModel, keyword: string): boolean {
    if (normalizeMatchText(model.model).includes(keyword)) return true;
    return model.variants.some(
      (variant: MatrixModelVariant) =>
        normalizeMatchText(variant.name).includes(keyword) ||
        variant.sku.includes(keyword),
    );
  }

  private buildNeedles(input: MatrixContextInput): string[] {
    const tokens: string[] = [];
    input.modelNames.forEach((name: string) => tokens.push(name));
    const extracted = input.question.match(/[A-Za-z]{1,5}\d{2,4}[A-Za-z]?/g);
    if (extracted) tokens.push(...extracted);
    return Array.from(
      new Set(
        tokens
          .map((token: string) => normalizeMatchText(token))
          .filter((token: string) => token.length >= 3),
      ),
    );
  }

  private readVariants(value: unknown): MatrixModelVariant[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (item): item is { sku?: unknown; name?: unknown } =>
          typeof item === 'object' && item !== null,
      )
      .map((item) => ({
        sku: typeof item.sku === 'string' ? item.sku : '',
        name: typeof item.name === 'string' ? item.name : '',
      }))
      .filter(
        (variant: MatrixModelVariant) =>
          variant.sku.length > 0 || variant.name.length > 0,
      );
  }
}
