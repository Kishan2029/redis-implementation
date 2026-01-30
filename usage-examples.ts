import RedisService from './redis-service';
import { getRedisConfig } from './redis-config';

/**
 * Example 1: Basic initialization and usage
 */
export async function basicUsageExample() {
  // Initialize Redis service
  const redisService = RedisService.getInstance(getRedisConfig());
  
  // Connect to Redis
  await redisService.connect();

  // Set a simple string value
  const setResult = await redisService.set('username', 'john_doe');
  console.log('Set result:', setResult);

  // Get the value back
  const getResult = await redisService.get<string>('username');
  console.log('Get result:', getResult);

  // Disconnect when done
  await redisService.disconnect();
}

/**
 * Example 2: Working with objects and TTL
 */
export async function objectWithTTLExample() {
  const redisService = RedisService.getInstance();
  await redisService.connect();

  // Store a user object with 1 hour TTL
  const user = {
    id: 123,
    name: 'John Doe',
    email: 'john@example.com',
    role: 'admin',
  };

  await redisService.set('user:123', user, { ttl: 3600 });

  // Retrieve the user object
  const result = await redisService.get<typeof user>('user:123');
  if (result.success && result.data) {
    console.log('User:', result.data);
    console.log('Name:', result.data.name);
  }

  await redisService.disconnect();
}

/**
 * Example 3: Session management
 */
export class SessionManager {
  private redis: RedisService;
  private readonly SESSION_TTL = 3600; // 1 hour

  constructor() {
    this.redis = RedisService.getInstance();
  }

  async createSession(userId: string, sessionData: any): Promise<string> {
    const sessionId = `session:${userId}:${Date.now()}`;
    
    const result = await this.redis.set(sessionId, sessionData, {
      ttl: this.SESSION_TTL,
    });

    if (!result.success) {
      throw new Error(`Failed to create session: ${result.error}`);
    }

    return sessionId;
  }

  async getSession<T = any>(sessionId: string): Promise<T | null> {
    const result = await this.redis.get<T>(sessionId);
    return result.success ? result.data || null : null;
  }

  async refreshSession(sessionId: string): Promise<boolean> {
    const result = await this.redis.expire(sessionId, this.SESSION_TTL);
    return result.success && result.data === true;
  }

  async destroySession(sessionId: string): Promise<boolean> {
    const result = await this.redis.delete(sessionId);
    return result.success && result.data === 1;
  }

  async getAllUserSessions(userId: string): Promise<string[]> {
    const result = await this.redis.keys(`session:${userId}:*`);
    return result.success ? result.data || [] : [];
  }
}

/**
 * Example 4: Cache implementation
 */
export class CacheService {
  private redis: RedisService;
  private readonly DEFAULT_TTL = 300; // 5 minutes

  constructor() {
    this.redis = RedisService.getInstance();
  }

  /**
   * Get from cache or compute and cache the value
   */
  async getOrSet<T>(
    key: string,
    fetchFn: () => Promise<T>,
    ttl: number = this.DEFAULT_TTL
  ): Promise<T> {
    // Try to get from cache
    const cached = await this.redis.get<T>(key);
    
    if (cached.success && cached.data !== null) {
      console.log(`Cache hit for key: ${key}`);
      return cached.data;
    }

    // Cache miss - fetch and store
    console.log(`Cache miss for key: ${key}`);
    const value = await fetchFn();
    
    await this.redis.set(key, value, { ttl });
    
    return value;
  }

  /**
   * Invalidate cache by pattern
   */
  async invalidate(pattern: string): Promise<number> {
    const keysResult = await this.redis.keys(pattern);
    
    if (!keysResult.success || !keysResult.data || keysResult.data.length === 0) {
      return 0;
    }

    const deleteResult = await this.redis.delete(...keysResult.data);
    return deleteResult.success ? deleteResult.data || 0 : 0;
  }
}

/**
 * Example 5: Rate limiting
 */
export class RateLimiter {
  private redis: RedisService;

  constructor() {
    this.redis = RedisService.getInstance();
  }

  /**
   * Check if request is allowed under rate limit
   * @param identifier - User ID or IP address
   * @param maxRequests - Maximum requests allowed
   * @param windowSeconds - Time window in seconds
   */
  async isAllowed(
    identifier: string,
    maxRequests: number = 100,
    windowSeconds: number = 60
  ): Promise<{ allowed: boolean; remaining: number; resetIn: number }> {
    const key = `rate_limit:${identifier}`;
    
    // Increment counter
    const countResult = await this.redis.getClient().incr(key);
    const count = countResult;

    if (count === 1) {
      // First request in window - set expiration
      await this.redis.expire(key, windowSeconds);
    }

    // Get TTL for reset time
    const ttlResult = await this.redis.ttl(key);
    const resetIn = ttlResult.success ? ttlResult.data || windowSeconds : windowSeconds;

    const allowed = count <= maxRequests;
    const remaining = Math.max(0, maxRequests - count);

    return { allowed, remaining, resetIn };
  }

  /**
   * Reset rate limit for an identifier
   */
  async reset(identifier: string): Promise<void> {
    await this.redis.delete(`rate_limit:${identifier}`);
  }
}

/**
 * Example 6: Distributed lock
 */
export class DistributedLock {
  private redis: RedisService;

  constructor() {
    this.redis = RedisService.getInstance();
  }

  /**
   * Acquire a distributed lock
   */
  async acquire(
    resource: string,
    ttl: number = 10,
    maxRetries: number = 3
  ): Promise<string | null> {
    const lockKey = `lock:${resource}`;
    const lockValue = `${Date.now()}:${Math.random()}`;

    for (let i = 0; i < maxRetries; i++) {
      const result = await this.redis.set(lockKey, lockValue, {
        ttl,
        nx: true, // Only set if not exists
      });

      if (result.success && result.data) {
        return lockValue;
      }

      // Wait before retry
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return null;
  }

  /**
   * Release a distributed lock
   */
  async release(resource: string, lockValue: string): Promise<boolean> {
    const lockKey = `lock:${resource}`;
    
    // Get current lock value
    const currentValue = await this.redis.get<string>(lockKey, false);
    
    // Only delete if we own the lock
    if (currentValue.success && currentValue.data === lockValue) {
      const deleteResult = await this.redis.delete(lockKey);
      return deleteResult.success && deleteResult.data === 1;
    }

    return false;
  }
}

/**
 * Example 7: Multi-service usage
 */
export async function multiServiceExample() {
  // Service A - Initialize and connect
  const redisService = RedisService.getInstance(getRedisConfig());
  await redisService.connect();

  // Service A - Store data
  await redisService.set('shared:config', {
    apiUrl: 'https://api.example.com',
    timeout: 5000,
  });

  // Service B - Gets the same instance automatically
  const redisFromServiceB = RedisService.getInstance();
  
  // Service B - Read the data stored by Service A
  const config = await redisFromServiceB.get('shared:config');
  console.log('Config from Service B:', config);

  // Any service can use the keys
  const allKeys = await redisService.keys('shared:*');
  console.log('All shared keys:', allKeys);

  await redisService.disconnect();
}

/**
 * Example 8: Error handling
 */
export async function errorHandlingExample() {
  const redisService = RedisService.getInstance();
  await redisService.connect();

  // All operations return a result object with success flag
  const result = await redisService.get('non-existent-key');
  
  if (result.success) {
    if (result.data === null) {
      console.log('Key does not exist');
    } else {
      console.log('Value:', result.data);
    }
  } else {
    console.error('Error occurred:', result.error);
  }

  await redisService.disconnect();
}
