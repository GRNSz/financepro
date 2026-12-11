import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { loadEnv } from './config/env.js';

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule, { rawBody: true, bodyParser: false });
  configureApp(app, { allowedOrigin: env.allowedOrigin, globalPrefix: 'api' });
  await app.listen(env.port);
}
await bootstrap();
