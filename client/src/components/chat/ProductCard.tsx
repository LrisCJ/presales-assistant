import type { CSSProperties } from 'react';
import type { ChatProductInfo, ProductDocument } from '@shared/api.interface';
import { PRODUCT_CATEGORY_LABELS, PRODUCT_DOC_KIND_LABELS } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface ProductCardProps {
  product: ChatProductInfo;
}

const cardStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--app-space-sm)',
  marginTop: 'var(--app-space-md)',
  padding: 'var(--app-space-lg)',
  border: '1px solid var(--app-color-border)',
  borderRadius: 'var(--app-radius-lg)',
  background: 'var(--app-color-surface)',
  boxShadow: 'var(--app-shadow-md)',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--app-space-sm)',
  flexWrap: 'wrap',
};

const nameStyle: CSSProperties = {
  fontSize: 16,
  fontWeight: 600,
  color: 'var(--app-color-text)',
  wordBreak: 'break-word',
};

const skuStyle: CSSProperties = {
  fontFamily: 'var(--app-font-mono)',
  fontSize: 12,
  fontWeight: 600,
  padding: '2px var(--app-space-sm)',
  borderRadius: 'var(--app-radius-sm)',
  background: 'var(--app-color-bg-alt)',
  color: 'var(--app-color-primary-dark)',
  wordBreak: 'break-all',
};

const categoryStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  padding: '2px var(--app-space-sm)',
  borderRadius: 'var(--app-radius-sm)',
  border: '1px solid var(--app-color-border)',
  color: 'var(--app-color-text-secondary)',
};

const metaRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--app-space-md)',
  flexWrap: 'wrap',
  fontSize: 13,
  color: 'var(--app-color-text-secondary)',
};

const metaKeyStyle: CSSProperties = {
  color: 'var(--app-color-text-muted)',
};

const linksRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--app-space-md)',
  flexWrap: 'wrap',
  fontSize: 13,
};

const docsSectionStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--app-space-xs)',
  paddingTop: 'var(--app-space-sm)',
  borderTop: '1px solid var(--app-color-border)',
};

const docRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 'var(--app-space-sm)',
  fontSize: 13,
  lineHeight: 1.6,
};

const docKindStyle: CSSProperties = {
  flexShrink: 0,
  fontSize: 12,
  color: 'var(--app-color-text-secondary)',
};

const docTitleStyle: CSSProperties = {
  wordBreak: 'break-word',
};

const emptyDocsStyle: CSSProperties = {
  fontSize: 13,
  color: 'var(--app-color-text-muted)',
};

const sectionTitleStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--app-color-text-secondary)',
};

const flashRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 'var(--app-space-sm)',
  flexWrap: 'wrap',
  fontSize: 13,
  lineHeight: 1.6,
};

const flashImageStyle: CSSProperties = {
  fontFamily: 'var(--app-font-mono)',
  fontSize: 12,
  color: 'var(--app-color-text)',
  wordBreak: 'break-all',
};

const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const renderDoc = (doc: ProductDocument) => (
    <div style={docRowStyle} key={`${doc.kind}-${doc.url}-${doc.title}`}>
      <span style={docKindStyle}>{PRODUCT_DOC_KIND_LABELS[doc.kind]}</span>
      <span style={docTitleStyle}>
        <UniversalLink to={doc.url} target="_blank" rel="noopener noreferrer">
          {doc.title}
        </UniversalLink>
      </span>
    </div>
  );

  return (
    <div style={cardStyle} aria-label={`产品信息：${product.productName}`}>
      <div style={headerStyle}>
        <span style={nameStyle}>{product.productName}</span>
        <span style={skuStyle}>{product.sku}</span>
        <span style={categoryStyle}>
          {PRODUCT_CATEGORY_LABELS[product.productCategory]}
        </span>
      </div>

      {product.productStage ? (
        <div style={metaRowStyle}>
          <span>
            <span style={metaKeyStyle}>产品阶段</span> {product.productStage}
          </span>
        </div>
      ) : null}

      {product.productUrl || product.wikiUrl ? (
        <div style={linksRowStyle}>
          {product.productUrl ? (
            <UniversalLink
              to={product.productUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              商详页
            </UniversalLink>
          ) : null}
          {product.wikiUrl ? (
            <UniversalLink
              to={product.wikiUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Wiki
            </UniversalLink>
          ) : null}
        </div>
      ) : null}

      <div style={docsSectionStyle}>
        {product.documents.length > 0 ? (
          product.documents.map(renderDoc)
        ) : (
          <div style={emptyDocsStyle}>
            未在该产品商详页 / Wiki 找到文档链接
          </div>
        )}
      </div>

      <div style={docsSectionStyle}>
        <span style={sectionTitleStyle}>出厂烧录</span>
        {product.flashes.length > 0 ? (
          product.flashes.slice(0, 3).map((flash) => (
            <div style={flashRowStyle} key={flash.sourceKey}>
              <span>JetPack {flash.jetpackVersion ?? '未记录'}</span>
              <span style={flashImageStyle}>{flash.flashImage ?? '镜像未记录'}</span>
              {flash.imageDate ? (
                <span style={metaKeyStyle}>{flash.imageDate}</span>
              ) : null}
              {flash.pcbaCode ? (
                <span style={metaKeyStyle}>PCBA {flash.pcbaCode}</span>
              ) : null}
              {flash.matchConfidence !== 'high' ? (
                <span style={metaKeyStyle}>按品号 / 载板对应</span>
              ) : null}
            </div>
          ))
        ) : product.productCategory === 'accessory' ? (
          <div style={emptyDocsStyle}>该 SKU 为配件 / 原厂套件，无出厂整机镜像</div>
        ) : (
          <div style={emptyDocsStyle}>未收录出厂烧录配置</div>
        )}
      </div>
    </div>
  );
};

export default ProductCard;
