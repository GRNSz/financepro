import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { PlanComponent } from './plan.component';
import { ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';
import { Redirector } from '../../core/redirect';

function setup(plan: 'free' | 'premium', api: Record<string, unknown>, query: Record<string, string> = {}) {
  const redirect = { to: vi.fn() };
  TestBed.configureTestingModule({
    imports: [PlanComponent],
    providers: [
      provideRouter([]),
      { provide: ApiService, useValue: api },
      { provide: Redirector, useValue: redirect },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => query[k] ?? null } } } },
    ],
  });
  const store = TestBed.inject(AppStore);
  store.me.set({ uid: 'u', displayName: 'A', currency: 'BRL', plan, limits: { maxActiveAccounts: 2, historyMonths: 12, csv: plan === 'premium' } });
  const fixture = TestBed.createComponent(PlanComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, redirect };
}
const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => { await f.whenStable(); f.detectChanges(); };

describe('PlanComponent', () => {
  it('free: lists what Premium adds and starts a monthly checkout', async () => {
    const checkout = vi.fn(async () => ({ url: 'https://checkout.stripe.com/c/pay/x' }));
    const { fixture, el, redirect } = setup('free', { checkout });
    expect(el.textContent).toContain('Plano grátis');
    expect(el.textContent).toContain('contas ilimitadas');
    el.querySelector<HTMLButtonElement>('[data-test="subscribe-month"]')!.click();
    await settle(fixture);
    expect(checkout).toHaveBeenCalledWith('month');
    expect(redirect.to).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/x');
  });

  it('free: starts a yearly checkout', async () => {
    const checkout = vi.fn(async () => ({ url: 'https://checkout.stripe.com/c/pay/y' }));
    const { fixture, el } = setup('free', { checkout });
    el.querySelector<HTMLButtonElement>('[data-test="subscribe-year"]')!.click();
    await settle(fixture);
    expect(checkout).toHaveBeenCalledWith('year');
  });

  it('premium: shows status and opens the customer portal', async () => {
    const portal = vi.fn(async () => ({ url: 'https://billing.stripe.com/p/session/x' }));
    const { fixture, el, redirect } = setup('premium', { portal });
    expect(el.textContent).toContain('Premium ativo');
    expect(el.querySelector('[data-test="subscribe-month"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-test="manage"]')!.click();
    await settle(fixture);
    expect(redirect.to).toHaveBeenCalledWith('https://billing.stripe.com/p/session/x');
  });

  it('after returning from checkout, thanks the user and re-checks the plan', async () => {
    const me = vi.fn(async () => ({ uid: 'u', displayName: 'A', currency: 'BRL', plan: 'premium', limits: {} }));
    const { fixture, el } = setup('free', { me }, { checkout: 'success' });
    await settle(fixture);
    expect(el.textContent).toContain('Obrigado');
    expect(me).toHaveBeenCalled();
  });
});
