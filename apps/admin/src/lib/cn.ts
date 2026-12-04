import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Joins class names (shadcn/ui's helper). Token classes only. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
