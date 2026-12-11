import { Injectable } from '@angular/core';

/** Só redirecionamos para o Stripe (https + *.stripe.com): evita open redirect vindo de resposta adulterada. */
export function isAllowedCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'stripe.com' || url.hostname.endsWith('.stripe.com'));
  } catch {
    return false;
  }
}

@Injectable({ providedIn: 'root' })
export class Redirector {
  to(url: string): void {
    if (!isAllowedCheckoutUrl(url)) throw new Error('Endereço de pagamento inválido.');
    window.location.assign(url);
  }
}
