export type AskStatus = 'idle' | 'preparing' | 'streaming' | 'done' | 'error';

export interface AskRequest {
  question: string;
  customer: string;
  docIds: string[];
}
