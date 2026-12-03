import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { setAdminFetch } from '@/lib/api';
import { session } from '@/lib/session';

afterEach(() => {
  cleanup();
  setAdminFetch(undefined);
  session.reset();
  sessionStorage.clear();
});

// jsdom lacks these; Radix uses them.
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
