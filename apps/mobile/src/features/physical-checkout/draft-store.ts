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
  /** R7 hostel delivery: memory only, sent with the order and dropped after it. */
  hostel: string | null;
  room: string;
  setHostel: (hostel: string) => void;
  setRoom: (room: string) => void;
  setWhatsapp: (on: boolean) => void;
  setAddress: (id: string | null) => void;
  setQuote: (id: string | null) => void;
  reset: () => void;
};

export const useCheckoutDraft = create<CheckoutDraft>((set) => ({
  addressId: null,
  quoteId: null,
  whatsapp: null,
  hostel: null,
  room: '',
  setHostel: (hostel) => set({ hostel }),
  setRoom: (room) => set({ room }),
  setWhatsapp: (whatsapp) => set({ whatsapp }),
  setAddress: (addressId) => set({ addressId, quoteId: null }),
  setQuote: (quoteId) => set({ quoteId }),
  reset: () => set({ addressId: null, quoteId: null, whatsapp: null, hostel: null, room: '' }),
}));
