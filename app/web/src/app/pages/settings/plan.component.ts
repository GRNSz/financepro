import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Redirector } from '../../core/redirect';
import { AppStore } from '../../core/store';

@Component({
  selector: 'app-plan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plan.component.html',
  styleUrl: './settings.shared.scss',
})
export class PlanComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly redirect = inject(Redirector);
  private readonly route = inject(ActivatedRoute);
  protected readonly store = inject(AppStore);

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly returnedFromCheckout = signal(false);

  async ngOnInit() {
    if (this.route.snapshot.queryParamMap.get('checkout') !== 'success') return;
    this.returnedFromCheckout.set(true);
    // O Premium só é liberado pelo webhook do Stripe: consulta algumas vezes até ele chegar.
    for (let i = 0; i < 6; i++) {
      await this.store.refreshMe();
      if (this.store.me()?.plan === 'premium') return;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  async subscribe(interval: 'month' | 'year') {
    await this.go(() => this.api.checkout(interval));
  }

  async manage() {
    await this.go(() => this.api.portal());
  }

  private async go(request: () => Promise<{ url: string }>) {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.redirect.to((await request()).url);
    } catch (e) {
      this.error.set((e as Error).message || 'Não foi possível abrir o pagamento.');
      this.busy.set(false);
    }
  }
}
