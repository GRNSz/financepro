import { ValidationPipe, type INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import express from 'express';

export interface AppOptions {
  allowedOrigin: string;
  /** Prefixo de rota (produção: 'api', pois o Hosting repassa o caminho completo ao Cloud Run). */
  globalPrefix?: string;
}

/** Baseline de segurança compartilhado por main.ts e pelos testes. */
export function configureApp(app: INestApplication, opts: AppOptions): void {
  if (opts.globalPrefix) app.setGlobalPrefix(opts.globalPrefix);
  app.use(helmet());
  // rawBody (necessário ao webhook) é preservado pelo Nest; limite de 100kb.
  app.use(express.json({ limit: '100kb', verify: (req: any, _res, buf) => (req.rawBody = buf) }));
  app.enableCors({
    // Origem estranha não recebe header CORS algum (requisições sem Origin, ex.: webhook, passam).
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => cb(null, !origin || origin === opts.allowedOrigin),
    credentials: false,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
}
