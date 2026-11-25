// 后端错误响应统一为 { error: { code, message, fieldErrors? } }，
// 这里集中解析出可展示文案，避免各页面重复实现。

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const readNonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

const firstFieldErrorMessage = (fieldErrors: unknown): string | undefined => {
  if (!isRecord(fieldErrors)) return undefined;
  const messages: unknown[] = Object.values(fieldErrors);
  for (const message of messages) {
    if (Array.isArray(message)) {
      const found = message.find(
        (item: unknown) => readNonEmptyString(item) !== undefined,
      );
      const text = readNonEmptyString(found);
      if (text) return text;
      continue;
    }
    const text = readNonEmptyString(message);
    if (text) return text;
  }
  return undefined;
};

const readResponsePayload = (error: unknown): unknown => {
  if (!isRecord(error) || !('response' in error)) return undefined;
  const response = error.response;
  if (!isRecord(response) || !('data' in response)) return undefined;
  const data = response.data;
  if (!isRecord(data) || !('error' in data)) return undefined;
  return data.error;
};

export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  const payload = readResponsePayload(error);
  if (isRecord(payload)) {
    if ('message' in payload) {
      const message = readNonEmptyString(payload.message);
      if (message) return message;
    }
    if ('fieldErrors' in payload) {
      const fieldMessage = firstFieldErrorMessage(payload.fieldErrors);
      if (fieldMessage) return fieldMessage;
    }
  }

  if (error instanceof Error) {
    const message = readNonEmptyString(error.message);
    if (message) return message;
  }

  return fallback;
};
