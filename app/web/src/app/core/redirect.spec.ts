import { isAllowedCheckoutUrl } from './redirect';

describe('isAllowedCheckoutUrl', () => {
  it.each(['https://checkout.stripe.com/c/pay/abc', 'https://billing.stripe.com/p/session/x'])('allows %s', (u) => {
    expect(isAllowedCheckoutUrl(u)).toBe(true);
  });
  it.each(['http://checkout.stripe.com/x', 'https://evil.example/stripe.com', 'https://stripe.com.evil.example/x', 'javascript:alert(1)', 'not a url'])('rejects %s', (u) => {
    expect(isAllowedCheckoutUrl(u)).toBe(false);
  });
});
