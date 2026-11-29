import { EVIDENCE_MAX_FILES } from '@nexa/api-contract';
import { useEffect, useRef, useState } from 'react';

import type { PreparedImage } from '@/features/stores/images/prepare-image';
import { errorCode, errorMessage } from '@/lib/api/error-message';
import { logger } from '@/lib/logger';

import { pickEvidence, uploadEvidence } from './evidence-upload';

export type EvidenceItem = {
  key: string;
  localUri: string;
  status: 'uploading' | 'uploaded' | 'failed';
  progress: number;
  evidenceId: string | null;
  message: string | null;
  canRetry: boolean;
};

/** Codes where uploading the same file again cannot help. */
const FINAL_CODES = ['EVIDENCE_TOO_LARGE', 'EVIDENCE_TYPE_NOT_ALLOWED'];

/**
 * Up to 5 evidence photos: pick → prepare → pre-signed upload with progress. Failed uploads
 * keep the prepared file so Try again doesn't redo the work. `ids` are the uploaded ones.
 */
export function useEvidence() {
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const files = useRef(new Map<string, PreparedImage>());
  const controllers = useRef(new Map<string, AbortController>());
  const seq = useRef(0);

  useEffect(() => {
    const running = controllers.current;
    return () => running.forEach((c) => c.abort());
  }, []);

  const patch = (key: string, change: Partial<EvidenceItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)));

  async function upload(key: string, image: PreparedImage) {
    controllers.current.get(key)?.abort();
    const abort = new AbortController();
    controllers.current.set(key, abort);
    patch(key, { status: 'uploading', progress: 0, message: null });
    try {
      const evidenceId = await uploadEvidence(
        image,
        (progress) => !abort.signal.aborted && patch(key, { progress }),
        abort.signal,
      );
      if (!abort.signal.aborted) patch(key, { status: 'uploaded', evidenceId, progress: 1 });
    } catch (error) {
      if (abort.signal.aborted) return;
      logger.warn(`[evidence] upload failed: ${errorCode(error) ?? 'unknown'}`);
      patch(key, {
        status: 'failed',
        message: errorMessage(error),
        canRetry: !FINAL_CODES.includes(errorCode(error) ?? ''),
      });
    }
  }

  async function add() {
    setPickError(null);
    if (items.length >= EVIDENCE_MAX_FILES) return;
    const picked = await pickEvidence();
    if (picked.status === 'cancelled') return;
    if (picked.status === 'failed') {
      setPickError(picked.error.message);
      return;
    }
    const key = `ev${seq.current++}`;
    files.current.set(key, picked.image);
    setItems((list) => [
      ...list,
      {
        key,
        localUri: picked.image.uri,
        status: 'uploading',
        progress: 0,
        evidenceId: null,
        message: null,
        canRetry: true,
      },
    ]);
    await upload(key, picked.image);
  }

  function retry(key: string) {
    const image = files.current.get(key);
    if (image) void upload(key, image);
  }

  function remove(key: string) {
    controllers.current.get(key)?.abort();
    controllers.current.delete(key);
    files.current.delete(key);
    setItems((list) => list.filter((i) => i.key !== key));
  }

  function clear() {
    controllers.current.forEach((c) => c.abort());
    controllers.current.clear();
    files.current.clear();
    setItems([]);
    setPickError(null);
  }

  return {
    items,
    pickError,
    add,
    retry,
    remove,
    clear,
    ids: items.filter((i) => i.status === 'uploaded').map((i) => i.evidenceId!),
    busy: items.some((i) => i.status === 'uploading'),
    hasFailed: items.some((i) => i.status === 'failed'),
    full: items.length >= EVIDENCE_MAX_FILES,
  };
}

export type EvidenceState = ReturnType<typeof useEvidence>;
