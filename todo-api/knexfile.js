import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDirectory = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(apiDirectory, '.env') });
const backendEnvPath = resolve(apiDirectory, '../backend/.env');
try {
  const backendEnvironment = dotenv.parse(readFileSync(backendEnvPath));
  for (const [key, value] of Object.entries(backendEnvironment)) {
    if (key !== 'PORT' && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const connection = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 2000,
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME || 'todo_app',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
      connectionTimeoutMillis: 2000,
    };

export default { client: 'pg', connection, acquireConnectionTimeout: 3000 };