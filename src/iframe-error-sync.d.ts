/**
 * UMD 方式引入 iframe-error-sync 时的全局类型声明。
 */
export {};

declare global {
  interface Window {
    __errorBridge?: {
      notifyHotUpdateStart?: () => void;
      notifyHotUpdateEnd?: () => void;
      reportError?: (partial?: {
        message?: string;
        level?: 'error' | 'warn' | 'fatal';
        stack?: string | null;
        meta?: object;
      }) => void;
    };
  }
}
