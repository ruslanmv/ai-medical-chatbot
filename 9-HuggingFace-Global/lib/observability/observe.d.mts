export type Stage = 'safety.pre' | 'rag.retrieve' | 'rag.keyword' | 'model.generate' | 'safety.post' | 'rag.faithfulness';
export interface ChatTrace {
  sync<T>(name: Stage, fn: () => T): T;
  async<T>(name: Stage, fn: () => Promise<T>): Promise<T>;
  finish(status: number): void;
}
export function beginChatTrace(options?: { env?: Record<string, string | undefined>; send?: typeof fetch; random?: () => number; now?: () => number }): ChatTrace;
