import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Limite por usuário autenticado (uid do token verificado). Rotas públicas caem no IP.
 * Precisa rodar DEPOIS do FirebaseAuthGuard, para que `req.user` já exista.
 * Atrás do Hosting/Cloud Run `req.ip` é o do proxy — por isso o uid é a chave principal.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, any>): Promise<string> {
    return req.user?.uid ? `u:${req.user.uid}` : req.ip;
  }
}
