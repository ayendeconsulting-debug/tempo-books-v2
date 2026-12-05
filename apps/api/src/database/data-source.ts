import 'reflect-metadata';
import { existsSync } from 'fs';
import { join } from 'path';
import { DataSource, DataSourceOptions } from 'typeorm';

/**
 * DataSource used by the TypeORM CLI (migration:generate / run / revert).
 *
 * Works from both src (ts-node, local dev) and dist (compiled JS, Railway):
 * __dirname is src/database or dist/database, so the globs below resolve
 * to .ts or .js files accordingly.
 *
 * Connection precedence mirrors config/database.config.ts:
 *   DIRECT_DATABASE_URL ?? DATABASE_URL  → URL + SSL (Railway)
 *   otherwise DB_HOST / DB_PORT / DB_USERNAME / DB_PASSWORD / DB_NAME (local)
 */

// The CLI runs outside Nest, so load apps/api/.env when present.
// Existing process env vars are not overridden.
const envFile = join(__dirname, '..', '..', '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const entities = [join(__dirname, '..', '**', '*.entity{.ts,.js}')];
// Only .js under dist (avoid matching emitted .d.ts files), only .ts under src.
const ext = __filename.endsWith('.ts') ? 'ts' : 'js';
const migrations = [join(__dirname, 'migrations', `*.${ext}`)];

const activeUrl =
  process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL;

const options: DataSourceOptions = activeUrl
  ? {
      type: 'postgres',
      url: activeUrl,
      ssl: { rejectUnauthorized: false },
      entities,
      migrations,
      synchronize: false,
      uuidExtension: 'pgcrypto',
      logging: ['error', 'migration'],
    }
  : {
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME ?? 'postgres',
      password: process.env.DB_PASSWORD ?? 'postgres',
      database: process.env.DB_NAME ?? 'tempo_books_v2',
      entities,
      migrations,
      synchronize: false,
      uuidExtension: 'pgcrypto',
      logging: ['error', 'migration'],
    };

const AppDataSource = new DataSource(options);
export default AppDataSource;
