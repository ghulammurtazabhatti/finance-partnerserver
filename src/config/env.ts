import 'dotenv/config';
import { z } from 'zod';

// An empty line in .env ("NAME=") means: use the default
const withDefault = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema);

export const envSchema = z
  .object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/finance_partner'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  DEFAULT_TIME_ZONE: z.string().default('Asia/Karachi'),
  CORS_ORIGIN: z.string().default('*'),
  // Testing only: allows closing a month on any day
  ALLOW_MONTH_END_ANY_DAY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
    // AI chat (Google Gemini). Without a key the app uses its simple rules.
    GEMINI_API_KEY: z.string().default(''),
    GEMINI_MODEL: withDefault(z.string().default('gemini-3.5-flash-lite')),
    AI_ENABLED: withDefault(
      z
        .enum(['true', 'false'])
        .default('true')
        .transform((v) => v === 'true'),
    ),
  })
  .refine((v) => !(v.NODE_ENV === 'production' && v.ALLOW_MONTH_END_ANY_DAY), {
    path: ['ALLOW_MONTH_END_ANY_DAY'],
    message: 'ALLOW_MONTH_END_ANY_DAY must not be true in production',
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = parsed.data;
