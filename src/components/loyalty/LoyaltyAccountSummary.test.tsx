import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { LoyaltyAccountSummary } from './LoyaltyAccountSummary';
import { currencies, loyalty } from '../../lib/api';
import { resetSelectedCurrencyCache } from '../../lib/money';
import { renderWithRoute } from '../../test/renderWithRoute';
import { axiosError, ok } from '../../test/paymentFixtures';

vi.mock('../../lib/api', () => ({ loyalty: { account: vi.fn() }, currencies: { list: vi.fn() } }));

describe('LoyaltyAccountSummary', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => {
    localStorage.clear();
    resetSelectedCurrencyCache();
  });

  it('shows the value of the points in the display currency', async () => {
    // given PLN at 4 zł per dollar
    localStorage.setItem('displayCurrency', 'PLN');
    vi.mocked(currencies.list).mockResolvedValue({ data: [{ code: 'PLN', symbol: 'zł', rateToUsd: 0.25 }] } as never);
    vi.mocked(loyalty.account).mockResolvedValue(ok({ balance: 175, tier: 'BRONZE', valueOfBalance: 1.75, lifetimeEarned: 175 }));

    // when
    renderWithRoute(<LoyaltyAccountSummary />);

    // then
    await waitFor(() => expect(screen.getByTestId('loyalty-value')).toHaveTextContent('7.00 zł'));
    expect(screen.getByTestId('loyalty-next-tier')).toHaveTextContent('100 points = 4.00 zł at checkout');
    expect(screen.getByTestId('loyalty-earning-rule')).toHaveTextContent('1 point per full 4.00 zł, including the part paid with a gift card');
  });

  it('shows balance, value, tier, lifetime points and the next tier', async () => {
    // given
    vi.mocked(loyalty.account).mockResolvedValue(ok({ balance: 1250, tier: 'SILVER', valueOfBalance: 12.5, lifetimeEarned: 1800 }));
    // when
    renderWithRoute(<LoyaltyAccountSummary />);
    // then
    expect(await screen.findByTestId('loyalty-balance')).toHaveTextContent('1,250 pts');
    expect(screen.getByTestId('loyalty-value')).toHaveTextContent('$12.50');
    expect(screen.getByTestId('loyalty-tier')).toHaveTextContent('SILVER');
    expect(screen.getByTestId('loyalty-lifetime')).toHaveTextContent('1,800 pts');
    expect(screen.getByTestId('loyalty-next-tier')).toHaveTextContent('3,200 more lifetime points to reach Gold');
  });

  it('defaults a new account to bronze and celebrates gold', async () => {
    // given
    vi.mocked(loyalty.account).mockResolvedValueOnce(ok({}));
    const { unmount } = renderWithRoute(<LoyaltyAccountSummary />);
    // then
    expect(await screen.findByTestId('loyalty-tier')).toHaveTextContent('BRONZE');
    expect(screen.getByTestId('loyalty-next-tier')).toHaveTextContent('1,000 more lifetime points to reach Silver');
    unmount();
    // given
    vi.mocked(loyalty.account).mockResolvedValueOnce(ok({ balance: 9000, tier: 'GOLD', valueOfBalance: 90, lifetimeEarned: 9000 }));
    // when
    renderWithRoute(<LoyaltyAccountSummary />);
    // then
    expect(await screen.findByTestId('loyalty-next-tier')).toHaveTextContent('top tier');
  });

  it('reports a failed load', async () => {
    // given
    vi.mocked(loyalty.account).mockRejectedValue(axiosError(500));
    // when
    renderWithRoute(<LoyaltyAccountSummary />);
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  });
});
