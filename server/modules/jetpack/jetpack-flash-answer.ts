import type { JetpackFlashSupport, JetpackFlashVersion, SkuProduct } from '@shared/api.interface';

/** 拼装四段结构的确定性回答：结论 / 依据与证据 / 置信度 / 参考链接 */
export function buildJetpackFlashAnswer(
  support: JetpackFlashSupport,
  product: SkuProduct,
): string {
  const productLabel: string = `${product.productName}（SKU ${product.sku}）`;
  const moduleLabel: string = support.module ?? '该产品';
  const hit: JetpackFlashVersion | undefined = support.versions.find(
    (item: JetpackFlashVersion) => item.version === support.askedVersion,
  );
  const hitModules: string = (hit?.modules ?? []).join('、');
  const allVersions: string = support.availableVersions.join(' / ');

  let conclusion: string;
  if (support.supported) {
    const hitVersionLabel: string = hit?.version ?? support.askedVersion;
    conclusion = hitModules
      ? `可以。${productLabel} 的产品 wiki 在「${support.sectionTitle}」章节中，JetPack ${hitVersionLabel} 下提供了 ${hitModules} 的刷写镜像下载包，可以按该页面步骤刷成 JetPack ${hitVersionLabel}。`
      : `可以。${productLabel} 的产品 wiki 在「${support.sectionTitle}」章节中列出了 JetPack ${hitVersionLabel} 的刷写镜像。`;
  } else if (hit) {
    conclusion = `暂未确认。${productLabel} 的产品 wiki 在「${support.sectionTitle}」章节中，JetPack ${hit.version} 下列出的是 ${hitModules || '其他模组'} 的刷写镜像，没有列出 ${moduleLabel} 对应的镜像；wiki 未列出不等于不支持，建议向技术支持确认该模组是否有对应 BSP。`;
  } else {
    conclusion = `暂未确认。${productLabel} 的产品 wiki 在「${support.sectionTitle}」章节中列出的是 JetPack ${allVersions} 的刷写镜像，没有 JetPack ${support.askedVersion} 的下载包；wiki 未列出不等于不支持，建议向技术支持确认该版本是否提供。`;
  }

  const evidenceLines: string[] = [
    `1. 产品 wiki：${support.wikiTitle}（${support.wikiUrl}）`,
    `2. 章节：${support.sectionTitle} / Prepare the Jetpack Image`,
    `3. wiki 版本表列出的 JetPack 版本：${allVersions || '未列出'}；本产品对应模组：${support.module ?? '未从产品名识别（按 wiki 表格所列模组核对）'}`,
  ];
  if (support.evidence.length > 0) {
    evidenceLines.push(
      `4. 原文：${support.evidence
        .slice(0, 3)
        .map((line: string) => line.replace(/\s*\|\s*/g, ' | '))
        .join('；')}`,
    );
  }

  const confidence: string = support.supported
    ? '高。依据为产品官方 wiki 刷写章节的版本表原文，可直接对照下载包。'
    : '中。产品官方 wiki 的刷写章节未列出该版本 / 模组，按「资料未覆盖」处理，需向技术支持确认。';

  return [
    '结论',
    conclusion,
    '',
    '依据与证据',
    evidenceLines.join('\n'),
    '',
    '置信度',
    confidence,
    '',
    '参考链接',
    `- ${support.wikiTitle} — ${support.wikiUrl}`,
  ].join('\n');
}
