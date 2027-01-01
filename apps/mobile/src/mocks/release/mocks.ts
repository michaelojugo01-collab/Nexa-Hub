/**
 * What `@nexa/mocks` is in a release build against the real API (audit S-08; metro.config.js swaps
 * it): no pretend servers, no test people, no mock passwords. Nothing here runs, because
 * `config.useMocks` is false there; the origins match no address.
 */
const NONE = 'no-mocks-in-this-build:';

export const MOCK_CHECKOUT_ORIGIN = NONE;
export const MOCK_FILES_ORIGIN = NONE;

export function createMockBackend(): never {
  throw new Error('The mock backend is not in this build.');
}

export function setMockLogger() {}
export function setTicketHash() {}
