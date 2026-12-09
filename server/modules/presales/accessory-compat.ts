/** 第三方配件兼容性：识别「客户拿别的品牌配件问能不能用」并注入平替推荐上下文 */

export interface AccessoryCategoryRule {
  category: string;
  label: string;
  pattern: RegExp;
}

export interface AccessorySubstitute {
  category: string;
  productName: string;
  productUrl: string | null;
  specNote: string | null;
}

export interface AccessoryDetection {
  categories: string[];
  labels: string[];
}

const ACCESSORY_CATEGORY_RULES: AccessoryCategoryRule[] = [
  {
    category: 'ssd',
    label: 'SSD / 固态硬盘（M.2 NVMe）',
    pattern: /ssd|固态|硬盘|nvme|m\.?2|2280|emmc/i,
  },
  {
    category: 'memory',
    label: '内存 / 内存条',
    pattern: /内存条|内存|ddr[45]?|lpddr[45]?|\bram\b/i,
  },
  {
    category: 'wifi',
    label: '无线网卡 / Wi-Fi 模块',
    pattern: /无线网卡|网卡|wifi|wi-fi|wlan|蓝牙模块/i,
  },
  {
    category: 'cellular',
    label: '4G / 5G 通信模块',
    pattern: /4g模块|5g模块|lte模块|通信模块|上网卡|mini-?pcie/i,
  },
  {
    category: 'camera',
    label: '摄像头模组 / CSI 相机',
    pattern: /摄像头模组|摄像头|相机|mipi|csi|gmsl/i,
  },
  {
    category: 'power',
    label: '电源适配器 / 供电',
    pattern: /适配器|充电器|电源|dc头|xt30/i,
  },
];

/** 客户在问「能不能用」 */
const COMPAT_INTENT_PATTERN =
  /能不能|能否|可不可以|可以用|能用|可用|兼容|适配|适用|匹配|支持吗|支持么|装得上|装得下|插得上|插不进|换(?:一|个|成|掉|大)|替换|平替/i;

/** 明确提到第三方品牌或外部采购渠道 */
const THIRD_PARTY_PATTERN =
  /三星|samsung|海力士|hynix|镁光|micron|英睿达|crucial|金士顿|kingston|西数|西部数据|wd\b|闪迪|sandisk|铠侠|kioxia|东芝|toshiba|希捷|seagate|威刚|海盗船|光威|致态|梵想|雷克沙|lexar|绿联|奥睿科|orico|安克|anker|绿巨能|第三方|别的品牌|其他品牌|其它品牌|市面上|淘宝|京东|拼多多|闲鱼/i;

export const detectAccessoryCompatibility = (
  question: string,
): AccessoryDetection | null => {
  if (!COMPAT_INTENT_PATTERN.test(question)) return null;
  const matched: AccessoryCategoryRule[] = ACCESSORY_CATEGORY_RULES.filter(
    (rule: AccessoryCategoryRule) => rule.pattern.test(question),
  );
  if (matched.length === 0) return null;
  if (!THIRD_PARTY_PATTERN.test(question)) return null;
  return {
    categories: matched.map((rule: AccessoryCategoryRule) => rule.category),
    labels: matched.map((rule: AccessoryCategoryRule) => rule.label),
  };
};

export const renderAccessoryContext = (
  detection: AccessoryDetection,
  substitutes: AccessorySubstitute[],
): string => {
  const lines: string[] = [
    `【第三方配件兼容性】客户在问非我方产品能否用在我们的设备上，配件类别：${detection.labels.join('、')}。`,
    '回答必须按以下顺序给出：',
    '1. 先给「理论可用性」结论，三选一：理论可用 / 理论上不可用 / 需向客户确认；并从我们设备侧资料逐条给依据（插槽类型与数量、支持的尺寸与协议、供电与散热条件），只用【商详页规格】【参数对比表】或资料中出现的内容，不得凭经验推测。',
    '2. 结论后必须明确写一句「未经我方实机测试，不保证一定能用」。',
    '3. 再推荐我们的平替配件（见下方【我们的替代配件】），给出名称、关键规格与链接。',
    '客户提到的第三方品牌与型号只用于兼容性判断：不报价、不评价其优劣、不推荐其购买渠道，也不要把它写进我们的推荐清单。',
  ];
  if (substitutes.length === 0) {
    lines.push(
      '【我们的替代配件】我方暂无该品类的平替配件，写「需向产品同事确认」后再推荐，不得编造型号或链接。',
    );
  } else {
    lines.push('【我们的替代配件】（可直接推荐给客户）');
    substitutes.forEach((item: AccessorySubstitute) => {
      const spec: string = item.specNote ? ` — ${item.specNote}` : '';
      const url: string = item.productUrl ? ` — ${item.productUrl}` : '';
      lines.push(`- ${item.productName}${spec}${url}`);
    });
  }
  return lines.join('\n');
};
