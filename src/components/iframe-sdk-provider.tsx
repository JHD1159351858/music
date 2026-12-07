'use client';

import Script from 'next/script';
import { useSyncExternalStore } from 'react';

declare global {
  interface Window {
    IframeErrorSync?: {
      child: {
        create: (options?: { debug?: boolean; reporters?: string }) => {
          init: () => Window['__errorBridge'];
        };
      };
    };
    IframeElementPicker?: {
      child: {
        create: (options?: {
          debug?: boolean;
          computedStyleProps?: string[];
        }) => { init: () => unknown; destroy: () => void };
      };
    };
  }
}

// Whether a document is embedded cannot change during its lifetime.
const subscribe = () => () => {};
const isEmbedded = () => window.self !== window.top;
const serverSnapshot = () => false;

export function IframeSdkProvider({ children }: { children: React.ReactNode }) {
  const embedded = useSyncExternalStore(subscribe, isEmbedded, serverSnapshot);

  return <>
    {children}
    {embedded && <>
      <Script
        src="https://robot.chaoxing.com/coder-sdk/iframe-route-sync/child.umd.js?v=1791442089423"
        onLoad={() => window.IframeRouteSync?.child.create({ debug: false }).init()}
      />
      <Script
        src="https://robot.chaoxing.com/coder-sdk/iframe-error-sync/child.umd.js?v=1791442089423"
        onLoad={() => {
          window.__errorBridge = window.IframeErrorSync?.child.create({ debug: false, reporters: 'auto' }).init();
        }}
      />
      <Script
        src="https://robot.chaoxing.com/coder-sdk/iframe-element-picker/child.umd.js?v=1791442089423"
        onLoad={() => window.IframeElementPicker?.child.create({ debug: false }).init()}
      />
    </>}
  </>;
}
