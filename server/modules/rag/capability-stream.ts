export type StreamChunk = Record<string, unknown>;

function isAsyncIterable(value: unknown): value is AsyncIterable<StreamChunk> {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { [Symbol.asyncIterator]?: unknown };
  return typeof candidate[Symbol.asyncIterator] === 'function';
}

/** 归一化 capability 流式返回：可能是 AsyncIterable，也可能是 { output: AsyncIterable } */
export function toAsyncIterable(value: unknown): AsyncIterable<StreamChunk> {
  if (isAsyncIterable(value)) return value;

  if (typeof value === 'object' && value !== null && 'output' in value) {
    const output = (value as { output?: unknown }).output;
    if (isAsyncIterable(output)) return output;
  }

  throw new Error('AI 能力返回了无法识别的流式结果');
}

export async function collectStreamText(
  value: unknown,
  readChunk: (chunk: StreamChunk) => string,
  maxChars = 20000,
): Promise<string> {
  let text = '';

  for await (const chunk of toAsyncIterable(value)) {
    text += readChunk(chunk);
    if (text.length >= maxChars) break;
  }

  return text.trim();
}
