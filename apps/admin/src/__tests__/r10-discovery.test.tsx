import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel, signInAs } from '@/test/render';

const REASON = 'Agreed in the weekly content meeting.';

afterEach(() => vi.restoreAllMocks());

describe('discovery (R10)', () => {
  it.each([
    ['moderator', true],
    ['super_admin', true],
    ['support', false],
    ['finance', false],
  ] as const)('%s sees the section: %s', async (as, shown) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-discovery')).toBe(shown);
  });

  it('creates a draft, keeps the form open on a refusal, then saves the items', async () => {
    const backend = freshBackend();
    await signInAs('moderator');
    const { user } = await renderPanel('/discovery', { backend });
    await user.click(await screen.findByTestId('collection-new'));
    await user.type(await screen.findByTestId('collection-title'), 'Exam season');
    await user.type(screen.getByTestId('collection-reason'), REASON);
    await user.click(screen.getByTestId('collection-save'));
    const row = await screen.findByTestId('collection-exam-season');
    expect(row).toHaveTextContent('Draft');
    expect(within(row).queryByTestId('collection-unpublish-exam-season')).toBeNull();

    await user.click(screen.getByTestId('collection-edit-exam-season'));
    await user.type(await screen.findByTestId('collection-items'), 'prd_nope');
    await user.type(screen.getByTestId('collection-reason'), REASON);
    await user.click(screen.getByTestId('collection-save'));
    expect(await screen.findByTestId('collection-error')).toBeInTheDocument();
    expect(screen.getByTestId('collection-items')).toHaveValue('prd_nope');

    const ids = (await backend.products.listedRecords()).slice(0, 4).map((p) => p.id);
    await user.clear(screen.getByTestId('collection-items'));
    await user.type(screen.getByTestId('collection-items'), ids.join(' '));
    await user.click(screen.getByTestId('collection-save'));
    await waitFor(async () => {
      const saved = (await adminApi.listCollections()).data.find((c) => c.slug === 'exam-season')!;
      expect(saved.items.map((i) => i.id)).toEqual(ids);
    });
  });

  it('unpublishes a live collection with a reason', async () => {
    const { user } = await renderPanel('/discovery', { as: 'moderator' });
    await user.click(await screen.findByTestId('collection-unpublish-back-to-school'));
    await user.type(await screen.findByTestId('collection-action-dialog-reason'), REASON);
    await user.click(screen.getByTestId('collection-action-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('collection-back-to-school')).toHaveTextContent('Unpublished'),
    );
  });

  it('a moderator sees the weights but can’t change them', async () => {
    await renderPanel('/discovery?tab=weights', { as: 'moderator' });
    expect(await screen.findByTestId('weight-recency')).toBeDisabled();
    expect(screen.queryByTestId('weights-save')).toBeNull();
  });

  it('a super-admin changes weights; the server refuses a total other than 1', async () => {
    const { user } = await renderPanel('/discovery?tab=weights', { as: 'super_admin' });
    const recency = await screen.findByTestId('weight-recency');
    await user.clear(recency);
    await user.type(recency, '0.35');
    await user.click(screen.getByTestId('weights-save'));
    await user.type(await screen.findByTestId('weights-dialog-reason'), REASON);
    await user.click(screen.getByTestId('weights-dialog-confirm'));
    expect(await within(screen.getByTestId('weights-dialog')).findByRole('alert')).toBeVisible();
    expect((await adminApi.getFeedWeights()).weights.recency).toBe(0.25);
    await user.keyboard('{Escape}');

    const velocity = screen.getByTestId('weight-velocity');
    await user.clear(velocity);
    await user.type(velocity, '0.2');
    await user.click(screen.getByTestId('weights-save'));
    await user.type(await screen.findByTestId('weights-dialog-reason'), REASON);
    await user.click(screen.getByTestId('weights-dialog-confirm'));
    await waitFor(async () =>
      expect((await adminApi.getFeedWeights()).weights).toMatchObject({
        recency: 0.35,
        velocity: 0.2,
      }),
    );
  });

  // Chidi hasn't agreed to personalisation, so even staff see the feed without it.
  it('previews a feed with the server’s breakdown and no personal data', async () => {
    const { user } = await renderPanel('/discovery?tab=preview', { as: 'super_admin' });
    await user.type(await screen.findByTestId('preview-user'), 'usr_chidi');
    await user.click(screen.getByTestId('preview-show'));
    await waitFor(() =>
      expect(screen.getByTestId('preview-label')).toHaveTextContent(
        /^Chidi · .*personalisation off/,
      ),
    );
    const choices = within(screen.getByTestId('preview-personalised')).getAllByRole('option');
    expect(choices.map((o) => o.textContent)).toEqual(['The person’s own choice', 'Off']);
    expect(document.body.textContent).not.toMatch(/8055550000/);
    expect(within(screen.getByTestId('preview-table')).getAllByRole('row').length).toBeGreaterThan(
      3,
    );
  });

  it('excludes a store from the leaderboards and puts it back', async () => {
    const { user } = await renderPanel('/discovery?tab=exclusions', { as: 'moderator' });
    await user.type(await screen.findByTestId('exclusion-store'), 'adaezeprints');
    await user.click(screen.getByTestId('exclusion-add'));
    await user.type(await screen.findByTestId('exclusion-dialog-reason'), REASON);
    await user.click(screen.getByTestId('exclusion-dialog-confirm'));
    await user.click(await screen.findByTestId('exclusion-remove-adaezeprints'));
    await user.type(await screen.findByTestId('exclusion-remove-dialog-reason'), REASON);
    await user.click(screen.getByTestId('exclusion-remove-dialog-confirm'));
    await waitFor(() =>
      expect(screen.queryByTestId('exclusion-remove-adaezeprints')).not.toBeInTheDocument(),
    );
  });

  it('features a collection in the For You feed at one of the server’s positions', async () => {
    const { user } = await renderPanel('/featured?placement=feed', { as: 'moderator' });
    await user.click(await screen.findByTestId('featured-add'));
    const position = await screen.findByTestId('featured-position');
    expect(
      within(position)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['3', '12', '24']);
    const create = vi.spyOn(adminApi, 'createFeatured');
    const local = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16);
    await user.selectOptions(position, '12');
    await user.type(screen.getByTestId('featured-product'), 'col_fx_designers');
    await user.type(screen.getByTestId('featured-start'), local(20));
    await user.type(screen.getByTestId('featured-end'), local(22));
    await user.type(screen.getByTestId('featured-reason'), REASON);
    await user.click(screen.getByTestId('featured-confirm'));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          placement: 'feed',
          position: 12,
          collectionId: 'col_fx_designers',
        }),
      ),
    );
  });
});
