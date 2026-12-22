import type { BundleCover as Cover } from '@nexa/api-contract';
import Image from 'next/image';

/**
 * A bundle's cover (R1): the uploaded image, or a collage of up to four item covers (the
 * server picks them). Decorative: the title next to it says what it is.
 */
export function BundleCover({
  cover,
  sizes,
  priority = false,
  className = '',
}: {
  cover: Cover;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const urls = cover.imageUrls.slice(0, 4);
  if (cover.mode === 'upload' || urls.length <= 1) {
    return (
      <div
        className={`relative aspect-square overflow-hidden bg-surface-muted ${className}`}
        aria-hidden>
        {urls[0] ? (
          <Image
            src={urls[0]}
            alt=""
            fill
            sizes={sizes}
            priority={priority}
            className="object-cover"
          />
        ) : null}
      </div>
    );
  }
  const rows = urls.length > 2 ? [urls.slice(0, 2), urls.slice(2)] : [urls];
  return (
    <div
      className={`flex aspect-square flex-col gap-0.5 overflow-hidden bg-surface ${className}`}
      aria-hidden>
      {rows.map((row, r) => (
        <div key={r} className="flex flex-1 gap-0.5">
          {row.map((url) => (
            <div key={url} className="relative flex-1 bg-surface-muted">
              <Image
                src={url}
                alt=""
                fill
                sizes={sizes}
                priority={priority}
                className="object-cover"
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
