import { capabilityClient } from '@lark-apaas/client-toolkit';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';

const IMAGE_PLUGIN_ID = 'presales_image_recognizer';
const IMAGE_ACTION_KEY = 'imageUnderstanding';
const CHUNK_IDLE_TIMEOUT_MS = 60000;
const INSIGHT_MAX_LENGTH = 3500;

/** 单张图片上限，超过直接提示重新压缩，不做静默裁剪 */
export const CHAT_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

interface ImageUnderstandingChunk {
  content?: string;
}

export interface RecognizedImage {
  /** 图片访问链接，用于记录与消息内回显，上传失败时为空 */
  url: string | null;
  description: string;
}

const timeout = <T>(promise: Promise<T>, ms: number, message: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value: T) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

/** 上传图片并调用图片理解能力，返回结构化识别文本（流式回调用于边识别边展示） */
export const recognizeChatImage = async (
  file: File,
  onProgress?: (text: string) => void,
): Promise<RecognizedImage> => {
  const dataloom = await getDataloom();
  const bucket = dataloom.storage.from(getDefaultBucketId());
  const { data, error } = await bucket.uploadFile(file);
  if (error) throw error;

  const stream = capabilityClient
    .load(IMAGE_PLUGIN_ID)
    .callStream<ImageUnderstandingChunk>(IMAGE_ACTION_KEY, {
      images: [JSON.stringify(data)],
    });

  const iterator: AsyncIterator<ImageUnderstandingChunk> = stream[Symbol.asyncIterator]();
  let text = '';
  for (;;) {
    const next = await timeout(
      iterator.next(),
      CHUNK_IDLE_TIMEOUT_MS,
      '图片识别超时，请重试或换一张更清晰的图片',
    );
    if (next.done === true) break;
    const piece = typeof next.value?.content === 'string' ? next.value.content : '';
    if (!piece) continue;
    text += piece;
    onProgress?.(text);
  }

  const description = text.trim();
  if (!description) throw new Error('图片识别没有返回内容，请重试或换一张更清晰的图片');

  return {
    url: data.download_url ?? null,
    description:
      description.length > INSIGHT_MAX_LENGTH
        ? description.slice(0, INSIGHT_MAX_LENGTH)
        : description,
  };
};
