/** JetPack 与 Ubuntu 版本对照：客户问「这个设备能刷什么系统 / 哪个 Ubuntu 版本」时注入 */

export interface JetpackUbuntuRow {
  jetpackMajor: string;
  ubuntuVersion: string;
  supportedDevices: string;
  note: string | null;
}

export interface SystemVersionProductRef {
  sku: string;
  productName: string;
}

const SYSTEM_VERSION_INTENT_PATTERN =
  /ubuntu|乌班图|系统版本|操作系统|os\s*版本|系统镜像|刷机|刷系统|重刷|重装系统|换系统|jetpack|l4t/i;

export const detectSystemVersionQuestion = (question: string): boolean =>
  SYSTEM_VERSION_INTENT_PATTERN.test(question);

export const renderSystemVersionContext = (
  rows: JetpackUbuntuRow[],
  products: SystemVersionProductRef[],
): string => {
  if (rows.length === 0) return '';
  const lines: string[] = [];
  const deviceLabels: string[] = products.map(
    (item: SystemVersionProductRef) => `${item.productName}（SKU ${item.sku}）`,
  );
  if (deviceLabels.length > 0) {
    lines.push(`【当前设备】${deviceLabels.join('；')}`);
  }
  lines.push('【JetPack 与 Ubuntu 版本对照】（版本对应关系，可直接引用）');
  rows.forEach((row: JetpackUbuntuRow) => {
    const note: string = row.note ? `（${row.note}）` : '';
    lines.push(
      `- ${row.jetpackMajor} → ${row.ubuntuVersion}｜支持：${row.supportedDevices}${note}`,
    );
  });
  lines.push(
    '回答要求：',
    '1. 客户问「这个设备能刷什么版本的 Ubuntu / 系统」时，先取该设备资料里标注支持的 JetPack 版本（【商详页规格】的 Jetpack Version、资料库里的支持固件版本、出厂固件），再按上表换算成对应 Ubuntu 版本，逐条给出「JetPack 版本 → Ubuntu 版本」；不要直接按模组系列套用上表的支持范围。',
    '2. 该设备支持的 JetPack 版本在资料中没有覆盖时，写「需向产品同事确认」，不得用上表的通用支持范围替代该设备的实际支持情况；【出厂固件】只代表出厂预装版本，不等于该设备支持的全部版本。',
    '3. 按当前设备的 SoC 判断上限：Xavier 系列最高 JetPack 5.1.8（Ubuntu 20.04，已 EOL），不支持 JetPack 6.x / Ubuntu 22.04 / Ubuntu 24.04；Orin 系列最高 JetPack 6.x（Ubuntu 22.04）；Orin Nano / Orin NX（含 Super）在 JetPack 7.x 起对应 Ubuntu 24.04。上表没有的组合不得声称已支持，写「需向产品同事确认」。',
    '4. 可以原样给出上表，并说明系统版本以 JetPack 版本为准，不建议脱离 JetPack 单独更换 Ubuntu 版本。',
    '5. 上下文里可能同时包含同系列其它型号（如 reComputer J4012）的资料，其上标注的 Jetpack / 支持固件版本不得套用到【当前设备】，只能引用属于当前设备自己的固件、规格与出货信息。',
  );
  return lines.join('\n');
};
