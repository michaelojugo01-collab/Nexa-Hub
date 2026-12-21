import { create } from 'zustand';

/**
 * The buyer's choices on the checkout screen (R5), kept while they add an address on another
 * screen. Ids only: no prices or totals live here.
 */
type CheckoutDraft = {
  addressId: string | null;
  quoteId: string | null;
  setAddress: (id: string | null) => void;
  setQuote: (id: string | null) => void;
  reset: () => void;
};

export const useCheckoutDraft = create<CheckoutDraft>((set) => ({
  addressId: null,
  quoteId: null,
  setAddress: (addressId) => set({ addressId, quoteId: null }),
  setQuote: (quoteId) => set({ quoteId }),
  reset: () => set({ addressId: null, quoteId: null }),
}));
