import { RedisConfig } from './redis-service';

/**
 * Environment-based Redis configuration
 */
export const getRedisConfig = (): RedisConfig => {
  const config: RedisConfig = {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
    db: parseInt(process.env.REDIS_DB || '0', 10),
    keyPrefix: process.env.REDIS_KEY_PREFIX || 'app',
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    connectTimeout: 10000,
    retryStrategy: (times: number) => {
      const delay = Math.min(times * 50, 2000);
      if (times > 10) {
        console.error('[Redis] Max retry attempts reached');
        return undefined;
      }
      return delay;
    },
  };

  return config;
};

/**
 * Redis configuration for different environments
 */
export const redisConfigs = {
  development: {
    host: 'localhost',
    port: 6379,
    keyPrefix: 'dev',
    db: 0,
  },
  
  test: {
    host: 'localhost',
    port: 6379,
    keyPrefix: 'test',
    db: 1,
  },
  
  staging: {
    host: process.env.REDIS_HOST || 'redis-staging.example.com',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
    keyPrefix: 'staging',
    db: 0,
    connectTimeout: 15000,
  },
  
  production: {
    host: process.env.REDIS_HOST || 'redis.example.com',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD,
    keyPrefix: 'prod',
    db: 0,
    connectTimeout: 20000,
    maxRetriesPerRequest: 5,
  },
} as const;

/**
 * Get configuration for current environment
 */
export const getCurrentConfig = (): RedisConfig => {
  const env = (process.env.NODE_ENV || 'development') as keyof typeof redisConfigs;
  return redisConfigs[env] || redisConfigs.development;
};
