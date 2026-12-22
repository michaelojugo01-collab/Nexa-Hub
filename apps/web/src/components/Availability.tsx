import type { Availability as AvailabilityWords } from '@nexa/api-contract';

const TONE: Record<AvailabilityWords['state'], string> = {
  in_stock: 'border-border text-text',
  low_stock: 'border-warning text-text',
  sold_out: 'border-error text-text',
};

/** The server's stock words for a physical item, with an icon (never colour alone). */
export function Availability({ availability }: { availability: AvailabilityWords }) {
  return (
    <span
      className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${TONE[availability.state]}`}
      data-testid="availability">
      <svg aria-hidden viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor">
        {availability.state === 'in_stock' ? (
          <path d="M3 8.5l3 3 7-7" strokeWidth="2" />
        ) : availability.state === 'low_stock' ? (
          <path d="M8 3v6M8 12v1" strokeWidth="2" />
        ) : (
          <path d="M4 4l8 8M12 4l-8 8" strokeWidth="2" />
        )}
      </svg>
      {availability.label}
    </span>
  );
}
