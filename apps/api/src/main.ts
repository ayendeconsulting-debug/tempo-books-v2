import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  const allowedOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((s) => s.trim())
    : ['http://localhost:3006', 'http://127.0.0.1:3006'];
  // Phase 40.7: the standalone admin console (admin.gettempo.ca in production).
  const adminOrigins = process.env.ADMIN_URL
    ? process.env.ADMIN_URL.split(',').map((s) => s.trim())
    : ['http://localhost:3007', 'http://127.0.0.1:3007'];
  allowedOrigins.push(...adminOrigins.filter(Boolean));

  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  const port = process.env.PORT || 3005;
  await app.listen(port);
  console.log(`Tempo Bookkeeping API running on port ${port}`);
}

bootstrap();
