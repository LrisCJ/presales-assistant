import dayjs from 'dayjs';

/** 统一把接口返回的 ISO 时间格式化为「YYYY-MM-DD HH:mm」，非法值回退为占位符。 */
export const formatDateTime = (value: string | null | undefined): string => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '—';
};
