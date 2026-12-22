import { create } from 'zustand';

/**
 * The buyer's choices on the checkout screen (R5), kept while they add an address on another
 * screen. Ids only: no prices or totals live here.
 */
type CheckoutDraft = {
  addressId: string | null;
  quoteId: string | null;
  /** WhatsApp updates for this order (null = the buyer's saved setting). */
  whatsapp: boolean | null;
  setWhatsapp: (on: boolean) => void;
  setAddress: (id: string | null) => void;
  setQuote: (id: string | null) => void;
  reset: () => void;
};

export const useCheckoutDraft = create<CheckoutDraft>((set) => ({
  addressId: null,
  quoteId: null,
  whatsapp: null,
  setWhatsapp: (whatsapp) => set({ whatsapp }),
  setAddress: (addressId) => set({ addressId, quoteId: null }),
  setQuote: (quoteId) => set({ quoteId }),
  reset: () => set({ addressId: null, quoteId: null, whatsapp: null }),
}));
