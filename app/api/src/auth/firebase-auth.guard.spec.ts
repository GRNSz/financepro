import { Reflector } from '@nestjs/core';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { FirebaseAuthGuard } from './firebase-auth.guard.js';
import { IS_PUBLIC } from './public.decorator.js';

function ctx(headers: Record<string, string>, body: any = {}, isPublic = false) {
  const req: any = { headers, body };
  const handler = () => undefined;
  const klass = class {};
  const reflector = {
    getAllAndOverride: (key: string) => (key === IS_PUBLIC ? isPublic : undefined),
  } as unknown as Reflector;
  const context = {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => klass,
  } as unknown as ExecutionContext;
  return { req, context, reflector };
}

function guardWith(verify: (t: string, check?: boolean) => Promise<any>, reflector: Reflector) {
  const firebase = { auth: () => ({ verifyIdToken: verify }) } as any;
  return new FirebaseAuthGuard(firebase, reflector);
}

describe('FirebaseAuthGuard', () => {
  it('rejects a request without Authorization header', async () => {
    const { context, reflector } = ctx({});
    const guard = guardWith(async () => ({ uid: 'u1' }), reflector);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an invalid token', async () => {
    const { context, reflector } = ctx({ authorization: 'Bearer bad' });
    const guard = guardWith(async () => { throw new Error('bad'); }, reflector);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches uid from the verified token and checks revocation', async () => {
    const { req, context, reflector } = ctx({ authorization: 'Bearer good' });
    const verify = vi.fn(async () => ({ uid: 'u1', email: 'a@b.c' }));
    const guard = guardWith(verify, reflector);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toEqual({ uid: 'u1', email: 'a@b.c' });
    expect(verify).toHaveBeenCalledWith('good', true);
  });

  it('lets @Public() routes through without a header', async () => {
    const { context, reflector } = ctx({}, {}, true);
    const guard = guardWith(async () => { throw new Error('should not be called'); }, reflector);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('ignores a uid sent in the body', async () => {
    const { req, context, reflector } = ctx({ authorization: 'Bearer good' }, { uid: 'attacker' });
    const guard = guardWith(async () => ({ uid: 'u1' }), reflector);
    await guard.canActivate(context);
    expect(req.user.uid).toBe('u1');
  });
});
