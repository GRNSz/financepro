import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { SettingsComponent } from './settings.component';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { AppStore } from '../../core/store';

function setup() {
  const api = {
    deleteMe: vi.fn(async () => undefined), listAccounts: vi.fn(async () => []), listCategories: vi.fn(async () => []),
    me: vi.fn(async () => ({})),
  };
  const auth = { signOut: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({
    imports: [SettingsComponent],
    providers: [
      provideRouter([]),
      { provide: ApiService, useValue: api },
      { provide: AuthService, useValue: auth },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
    ],
  });
  const store = TestBed.inject(AppStore);
  store.me.set({ uid: 'u', displayName: 'A', currency: 'BRL', plan: 'free', limits: { maxActiveAccounts: 2, historyMonths: 12, csv: false } });
  const nav = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SettingsComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, api, auth, nav };
}
const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => { await f.whenStable(); f.detectChanges(); };

describe('SettingsComponent', () => {
  it('signs out and goes to /entrar', async () => {
    const { fixture, el, auth, nav } = setup();
    el.querySelector<HTMLButtonElement>('[data-test="sign-out"]')!.click();
    await settle(fixture);
    expect(auth.signOut).toHaveBeenCalled();
    expect(nav).toHaveBeenCalledWith('/entrar');
  });

  it('only enables account deletion after typing EXCLUIR, then deletes everything', async () => {
    const { fixture, el, api, auth, nav } = setup();
    el.querySelector<HTMLButtonElement>('[data-test="delete-account"]')!.click();
    fixture.detectChanges();
    const confirm = () => el.querySelector<HTMLButtonElement>('[data-test="confirm-delete-account"]')!;
    const input = el.querySelector<HTMLInputElement>('#confirm-text')!;
    expect(confirm().disabled).toBe(true);
    input.value = 'excluir';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm().disabled).toBe(true);
    input.value = 'EXCLUIR';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);
    confirm().click();
    await settle(fixture);
    expect(api.deleteMe).toHaveBeenCalled();
    expect(auth.signOut).toHaveBeenCalled();
    expect(nav).toHaveBeenCalledWith('/entrar');
  });
});
