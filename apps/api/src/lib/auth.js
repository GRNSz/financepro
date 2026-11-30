import { appCheck, auth } from './firebase.js';
import { config } from './config.js';

function unauthorized(reply, message = 'Autenticação necessária.') {
  return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message } });
}

export async function requireIdentity(request, reply) {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return unauthorized(reply);

  try {
    const token = await auth.verifyIdToken(authorization.slice(7), true);
    if (!token.uid || !token.auth_time || (config.firebaseProjectId && token.aud !== config.firebaseProjectId)) {
      return unauthorized(reply, 'Token inválido.');
    }
    request.identity = Object.freeze({ uid: token.uid, authTime: token.auth_time, email: token.email || null });
  } catch {
    return unauthorized(reply, 'Sua sessão expirou. Entre novamente.');
  }

  if (!config.requireAppCheck) return;
  const appCheckToken = request.headers['x-firebase-appcheck'];
  if (typeof appCheckToken !== 'string') {
    return reply.code(403).send({ error: { code: 'APP_CHECK_REQUIRED', message: 'Não foi possível validar este dispositivo.' } });
  }
  try {
    await appCheck.verifyToken(appCheckToken);
  } catch {
    return reply.code(403).send({ error: { code: 'APP_CHECK_INVALID', message: 'Não foi possível validar este dispositivo.' } });
  }
}

export function requireRecentLogin(maxAgeSeconds = 600) {
  return async function recentLogin(request, reply) {
    await requireIdentity(request, reply);
    if (reply.sent) return;
    if (Date.now() / 1000 - request.identity.authTime > maxAgeSeconds) {
      return reply.code(403).send({ error: { code: 'RECENT_LOGIN_REQUIRED', message: 'Confirme sua identidade para continuar.' } });
    }
  };
}
