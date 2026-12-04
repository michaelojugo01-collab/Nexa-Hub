import type { AdminExportRequest } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';

import { adminApi } from './api';
import { downloadFile } from './download';

/** Audited CSV export (the server logs who exported what, with which filters). */
export function useExport() {
  return useMutation({
    mutationFn: (body: AdminExportRequest) => adminApi.createExport(body),
    onSuccess: (file) => downloadFile(file.url, file.fileName),
  });
}
