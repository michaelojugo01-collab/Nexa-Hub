import { api, mockServer, publicApi } from '@/lib/api/client';
import { setKillSwitch, setServerFlag } from '@/test/admin-helpers';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

const ADAEZE = '+2348031234567';

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return (e as { code: string; message: string }).code;
  }
}

/** F12: what the phone sees when the admin panel switches something off. */
describe('kill switches and flags from the admin panel', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
  });

  it('publishing and uploads paused: the server’s message, the draft is kept', async () => {
    await signInAs(ADAEZE);
    await setKillSwitch('publishing', true);
    await expect(api.publishProduct('prd_001', 'public')).rejects.toMatchObject({
      code: 'PUBLISHING_DISABLED',
      message: 'Publishing is paused for a short while. Your product is saved as a draft.',
    });
    await setKillSwitch('uploads', true);
    expect(
      await codeOf(
        api.startProductUpload('prd_001', {
          kind: 'main',
          fileName: 'guide.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1000,
        } as never),
      ),
    ).toBe('UPLOADS_DISABLED');
  });

  it('checkout paused from the panel answers CHECKOUT_DISABLED', async () => {
    await signInAs('+2348055550000');
    await setKillSwitch('checkout', true);
    expect(
      await codeOf(
        api.createOrder(
          { productId: 'prd_002', expectedPrice: { amountKobo: 1, currency: 'NGN' } } as never,
          'key-1',
        ),
      ),
    ).toBe('CHECKOUT_DISABLED');
  });

  it('GET /v1/flags reflects the panel', async () => {
    expect((await publicApi.getAppFlags()).flags.servicesTab).toBe(false);
    await setServerFlag('servicesTab', true);
    expect((await publicApi.getAppFlags()).flags.servicesTab).toBe(true);
  });
});
