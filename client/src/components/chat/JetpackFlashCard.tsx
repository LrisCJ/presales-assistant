import type { JetpackFlashSupport, JetpackFlashVersion } from '@/types';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface JetpackFlashCardProps {
  support: JetpackFlashSupport;
}

const JetpackFlashCard = ({ support }: JetpackFlashCardProps) => (
  <div className="jetpack-flash">
    <div className="jetpack-flash-head">
      <span className="jetpack-flash-badge">Wiki 刷写章节</span>
      <span className={`jetpack-flash-verdict ${support.supported ? 'ok' : 'no'}`}>
        {support.supported
          ? `JetPack ${support.askedVersion} 有下载包`
          : `未列出 JetPack ${support.askedVersion}`}
      </span>
      <UniversalLink
        className="jetpack-flash-link"
        to={support.wikiUrl}
        target="_blank"
        rel="noreferrer"
      >
        查看产品 wiki
      </UniversalLink>
    </div>

    <div className="jetpack-flash-meta">
      依据：{support.wikiTitle} · {support.sectionTitle}
      {support.module ? ` · 本产品模组 ${support.module}` : ''}
    </div>

    <ul className="jetpack-flash-versions">
      {support.versions.map((item: JetpackFlashVersion) => (
        <li key={item.version} className={item.version === support.askedVersion ? 'hl' : ''}>
          <span className="version">JetPack {item.version}</span>
          <span className="modules">
            {item.modules.length > 0 ? item.modules.join('、') : '按模组区分'}
          </span>
        </li>
      ))}
    </ul>
  </div>
);

export default JetpackFlashCard;
