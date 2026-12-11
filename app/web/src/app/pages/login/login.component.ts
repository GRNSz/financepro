import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly mode = signal<'signin' | 'signup'>('signin');
  readonly email = signal('');
  readonly password = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly resetMessage = signal<string | null>(null);

  readonly valid = computed(
    () => EMAIL_RE.test(this.email().trim()) && this.password().length >= (this.mode() === 'signup' ? 6 : 1),
  );

  toggleMode() {
    this.mode.update((m) => (m === 'signin' ? 'signup' : 'signin'));
    this.error.set(null);
    this.resetMessage.set(null);
  }

  async forgotPassword() {
    const email = this.email().trim();
    this.error.set(null);
    if (!EMAIL_RE.test(email)) {
      this.resetMessage.set('Digite seu e-mail acima para receber o link.');
      return;
    }
    try {
      await this.auth.sendPasswordReset(email);
    } catch {
      // Mesma resposta de sucesso: não revela se o e-mail tem conta.
    }
    this.resetMessage.set('Se houver uma conta com esse e-mail, enviamos um link para redefinir a senha.');
  }

  async withGoogle() {
    await this.run(() => this.auth.signInWithGoogle());
  }

  async submit() {
    if (!this.valid() || this.busy()) return;
    const email = this.email().trim();
    const password = this.password();
    await this.run(() =>
      this.mode() === 'signin' ? this.auth.signInWithEmail(email, password) : this.auth.signUpWithEmail(email, password),
    );
  }

  private async run(action: () => Promise<void>) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      await this.router.navigateByUrl('/');
    } catch (e: any) {
      // Mensagens genéricas de propósito: não revelam se um e-mail já tem conta.
      if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return;
      this.error.set(
        this.mode() === 'signup'
          ? 'Não foi possível criar a conta. Confira os dados e tente de novo.'
          : 'E-mail ou senha incorretos.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
