import { NextResponse, type NextRequest } from 'next/server';

import { lowerCasePath } from '@/lib/lower-case';

/** Capitals in an address: a permanent redirect that keeps the query (?ref= must survive). */
export function proxy(request: NextRequest) {
  const to = lowerCasePath(request.nextUrl.pathname);
  if (!to) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = to;
  return NextResponse.redirect(url, 308);
}

// Pages only: never Next's own files, images or anything with a file name.
export const config = { matcher: ['/((?!_next/|.*\\.).+)'] };
