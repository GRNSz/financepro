import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { AccountsComponent } from './accounts.component';
import { CategoriesComponent } from './categories.component';
import { PlanComponent } from './plan.component';

@Component({
  selector: 'app-settings',
  imports: [AccountsComponent, CategoriesComponent, PlanComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly showDelete = signal(false);
  readonly confirmText = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  async signOut() {
    await this.auth.signOut();
    await this.router.navigateByUrl('/entrar');
  }

  async deleteAccount() {
    if (this.confirmText() !== 'EXCLUIR' || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.deleteMe();
      await this.auth.signOut();
      await this.router.navigateByUrl('/entrar');
    } catch (e) {
      this.error.set((e as Error).message || 'Não foi possível excluir a conta.');
      this.busy.set(false);
    }
  }
}
