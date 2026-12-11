import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FirebaseService } from '../firebase/firebase.service.js';
import { IS_PUBLIC } from './public.decorator.js';

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const match = header?.match(/^Bearer (.+)$/);
    if (!match) throw new UnauthorizedException();

    try {
      const decoded = await this.firebase.auth().verifyIdToken(match[1], true);
      req.user = { uid: decoded.uid, email: decoded.email, name: decoded.name };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
