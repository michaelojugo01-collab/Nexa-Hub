import type { ImportFileLink } from '@nexa/api-contract';

import { mockImports } from '@/lib/api/client';

/** Web build (screenshots, public pages later): the browser downloads the CSV. */
export async function shareImportFile(link: ImportFileLink) {
  const text = mockImports ? await mockImports.fileText(link.url) : null;
  const href =
    text === null ? link.url : URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = link.fileName;
  a.click();
  if (text !== null) setTimeout(() => URL.revokeObjectURL(href), 1000);
}
