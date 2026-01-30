# Redis Service - Production-Ready TypeScript Implementation

A robust, production-ready Redis service implementation in TypeScript with proper design patterns, error handling, and type safety.

## Features

✅ **Singleton Pattern** - Single Redis connection shared across your application  
✅ **Type Safety** - Full TypeScript support with generic types  
✅ **Error Handling** - Comprehensive error handling with custom error types  
✅ **Connection Management** - Automatic reconnection with configurable retry strategy  
✅ **Key Prefix Support** - Namespace your keys to avoid conflicts  
✅ **TTL Support** - Set expiration on keys  
✅ **Conditional Sets** - NX (set if not exists) and XX (set if exists) operations  
✅ **Pattern Matching** - Find keys using patterns  
✅ **Batch Operations** - Set/get multiple keys at once  
✅ **Production Ready** - Environment-based configuration, logging, and monitoring

## Installation

```bash
npm install ioredis
npm install --save-dev @types/node typescript
```

## Quick Start

```typescript
import RedisService from './redis-service';
import { getRedisConfig } from './redis-config';

// Initialize (only needed once in your application)
const redisService = RedisService.getInstance(getRedisConfig());
await redisService.connect();

// Set a value
await redisService.set('user:123', { name: 'John', email: 'john@example.com' });

// Get a value
const result = await redisService.get('user:123');
console.log(result.data); // { name: 'John', email: 'john@example.com' }

// Set with TTL (expires in 1 hour)
await redisService.set('session:abc', sessionData, { ttl: 3600 });

// Get all keys matching a pattern
const keys = await redisService.keys('user:*');
```

## Configuration

Create a `.env` file based on `.env.example`:

```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=your_password
REDIS_DB=0
REDIS_KEY_PREFIX=myapp
NODE_ENV=development
```

## API Reference

### Core Methods

#### `set<T>(key: string, value: T, options?: SetOptions)`
Set a value in Redis with optional TTL and conditions.

**Options:**
- `ttl?: number` - Time to live in seconds
- `nx?: boolean` - Only set if key doesn't exist
- `xx?: boolean` - Only set if key exists

```typescript
// Simple set
await redisService.set('key', 'value');

// Set with 1 hour TTL
await redisService.set('key', 'value', { ttl: 3600 });

// Set only if key doesn't exist
await redisService.set('key', 'value', { nx: true });
```

#### `get<T>(key: string, parseJson?: boolean)`
Get a value from Redis.

```typescript
const result = await redisService.get<User>('user:123');
if (result.success && result.data) {
  console.log(result.data.name);
}
```

#### `delete(...keys: string[])`
Delete one or more keys.

```typescript
await redisService.delete('key1', 'key2', 'key3');
```

#### `keys(pattern: string)`
Get all keys matching a pattern.

```typescript
const allUsers = await redisService.keys('user:*');
```

#### `exists(key: string)`
Check if a key exists.

```typescript
const result = await redisService.exists('user:123');
console.log(result.data); // true or false
```

#### `expire(key: string, ttl: number)`
Set expiration on an existing key.

```typescript
await redisService.expire('user:123', 3600);
```

## Usage Examples

### Session Management

```typescript
import { SessionManager } from './usage-examples';

const sessionManager = new SessionManager();

// Create session
const sessionId = await sessionManager.createSession('user123', {
  userId: 'user123',
  role: 'admin',
  loginTime: Date.now()
});

// Get session
const session = await sessionManager.getSession(sessionId);

// Refresh session TTL
await sessionManager.refreshSession(sessionId);

// Destroy session
await sessionManager.destroySession(sessionId);
```

### Caching

```typescript
import { CacheService } from './usage-examples';

const cache = new CacheService();

// Get from cache or fetch and cache
const userData = await cache.getOrSet(
  'user:123',
  async () => {
    // This function is only called on cache miss
    return await fetchUserFromDatabase('123');
  },
  3600 // Cache for 1 hour
);

// Invalidate cache by pattern
await cache.invalidate('user:*');
```

### Rate Limiting

```typescript
import { RateLimiter } from './usage-examples';

const rateLimiter = new RateLimiter();

// Check if request is allowed (100 requests per minute)
const result = await rateLimiter.isAllowed('user:123', 100, 60);

if (result.allowed) {
  // Process request
  console.log(`Remaining: ${result.remaining}, Reset in: ${result.resetIn}s`);
} else {
  // Reject request
  console.log('Rate limit exceeded');
}
```

### Distributed Lock

```typescript
import { DistributedLock } from './usage-examples';

const lock = new DistributedLock();

// Acquire lock
const lockValue = await lock.acquire('my-resource', 10);

if (lockValue) {
  try {
    // Perform critical section work
    await performCriticalOperation();
  } finally {
    // Always release the lock
    await lock.release('my-resource', lockValue);
  }
} else {
  console.log('Could not acquire lock');
}
```

## Multi-Service Architecture

The singleton pattern ensures that all services in your application share the same Redis connection:

```typescript
// Service A
const redisA = RedisService.getInstance(config);
await redisA.set('shared:data', { value: 100 });

// Service B (automatically gets the same instance)
const redisB = RedisService.getInstance();
const data = await redisB.get('shared:data');
```

## Error Handling

All methods return a `RedisOperationResult` with a `success` flag:

```typescript
const result = await redisService.get('key');

if (result.success) {
  if (result.data === null) {
    console.log('Key not found');
  } else {
    console.log('Value:', result.data);
  }
} else {
  console.error('Error:', result.error);
}
```

## Design Principles Applied

1. **Singleton Pattern** - Ensures single Redis connection across application
2. **Dependency Injection** - Configuration passed at initialization
3. **Interface Segregation** - Clean, focused interfaces for operations
4. **Error Handling** - Graceful error handling without throwing exceptions
5. **Type Safety** - Full TypeScript support with generics
6. **Separation of Concerns** - Service, config, and examples separated
7. **Open/Closed Principle** - Easy to extend without modifying core code

## Environment-Specific Configuration

```typescript
import { redisConfigs } from './redis-config';

// Use environment-specific config
const config = redisConfigs[process.env.NODE_ENV || 'development'];
const redisService = RedisService.getInstance(config);
```

## Best Practices

1. **Always check connection status** before operations
2. **Use key prefixes** to namespace your keys
3. **Set TTL on cache entries** to prevent memory bloat
4. **Use SCAN instead of KEYS** in production for pattern matching
5. **Handle errors gracefully** - check `result.success`
6. **Close connections** when application shuts down

## Testing

```bash
npm test
```

## License

MIT
