import RedisService, { RedisConfig } from './redis-service';

describe('RedisService', () => {
  let redisService: RedisService;
  const testConfig: RedisConfig = {
    host: 'localhost',
    port: 6379,
    keyPrefix: 'test',
    db: 1, // Use separate DB for tests
  };

  beforeAll(async () => {
    redisService = RedisService.getInstance(testConfig);
    await redisService.connect();
  });

  afterAll(async () => {
    await redisService.flushDb(); // Clean up test data
    await redisService.disconnect();
  });

  beforeEach(async () => {
    // Clean up before each test
    const keys = await redisService.keys('*');
    if (keys.success && keys.data && keys.data.length > 0) {
      await redisService.delete(...keys.data);
    }
  });

  describe('Basic Operations', () => {
    it('should set and get a string value', async () => {
      const setResult = await redisService.set('test-key', 'test-value');
      expect(setResult.success).toBe(true);

      const getResult = await redisService.get<string>('test-key');
      expect(getResult.success).toBe(true);
      expect(getResult.data).toBe('test-value');
    });

    it('should set and get an object', async () => {
      const testObject = { id: 1, name: 'Test User', active: true };
      
      await redisService.set('user:1', testObject);
      const result = await redisService.get<typeof testObject>('user:1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(testObject);
    });

    it('should return null for non-existent key', async () => {
      const result = await redisService.get('non-existent');
      
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should delete a key', async () => {
      await redisService.set('to-delete', 'value');
      
      const deleteResult = await redisService.delete('to-delete');
      expect(deleteResult.success).toBe(true);
      expect(deleteResult.data).toBe(1);

      const getResult = await redisService.get('to-delete');
      expect(getResult.data).toBeNull();
    });
  });

  describe('TTL Operations', () => {
    it('should set a key with TTL', async () => {
      await redisService.set('expiring-key', 'value', { ttl: 2 });
      
      const ttlResult = await redisService.ttl('expiring-key');
      expect(ttlResult.success).toBe(true);
      expect(ttlResult.data).toBeGreaterThan(0);
      expect(ttlResult.data).toBeLessThanOrEqual(2);
    });

    it('should set expiration on existing key', async () => {
      await redisService.set('key', 'value');
      
      const expireResult = await redisService.expire('key', 5);
      expect(expireResult.success).toBe(true);
      expect(expireResult.data).toBe(true);

      const ttlResult = await redisService.ttl('key');
      expect(ttlResult.data).toBeGreaterThan(0);
    });
  });

  describe('Conditional Sets', () => {
    it('should set only if not exists (NX)', async () => {
      const firstSet = await redisService.set('nx-key', 'first', { nx: true });
      expect(firstSet.success).toBe(true);

      const secondSet = await redisService.set('nx-key', 'second', { nx: true });
      expect(secondSet.success).toBe(true);
      expect(secondSet.data).toBe(false);

      const result = await redisService.get('nx-key');
      expect(result.data).toBe('first');
    });

    it('should set only if exists (XX)', async () => {
      const firstSet = await redisService.set('xx-key', 'first', { xx: true });
      expect(firstSet.data).toBe(false);

      await redisService.set('xx-key', 'initial');
      
      const secondSet = await redisService.set('xx-key', 'updated', { xx: true });
      expect(secondSet.success).toBe(true);

      const result = await redisService.get('xx-key');
      expect(result.data).toBe('updated');
    });
  });

  describe('Pattern Matching', () => {
    it('should find keys by pattern', async () => {
      await redisService.set('user:1', 'John');
      await redisService.set('user:2', 'Jane');
      await redisService.set('product:1', 'Laptop');

      const userKeys = await redisService.keys('user:*');
      expect(userKeys.success).toBe(true);
      expect(userKeys.data).toHaveLength(2);
      expect(userKeys.data).toContain('user:1');
      expect(userKeys.data).toContain('user:2');
    });

    it('should scan keys efficiently', async () => {
      for (let i = 0; i < 50; i++) {
        await redisService.set(`scan-test:${i}`, `value-${i}`);
      }

      const result = await redisService.scan('scan-test:*');
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(50);
    });
  });

  describe('Exists Check', () => {
    it('should check if key exists', async () => {
      await redisService.set('existing-key', 'value');

      const existsResult = await redisService.exists('existing-key');
      expect(existsResult.success).toBe(true);
      expect(existsResult.data).toBe(true);

      const notExistsResult = await redisService.exists('non-existing-key');
      expect(notExistsResult.data).toBe(false);
    });
  });

  describe('Counter Operations', () => {
    it('should increment a counter', async () => {
      const result1 = await redisService.increment('counter');
      expect(result1.data).toBe(1);

      const result2 = await redisService.increment('counter', 5);
      expect(result2.data).toBe(6);
    });

    it('should decrement a counter', async () => {
      await redisService.set('counter', '10');

      const result1 = await redisService.decrement('counter');
      expect(result1.data).toBe(9);

      const result2 = await redisService.decrement('counter', 3);
      expect(result2.data).toBe(6);
    });
  });

  describe('Multiple Keys Operations', () => {
    it('should get multiple keys at once', async () => {
      await redisService.set('key1', 'value1');
      await redisService.set('key2', 'value2');
      await redisService.set('key3', 'value3');

      const result = await redisService.mget<string>(['key1', 'key2', 'key3']);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(['value1', 'value2', 'value3']);
    });

    it('should delete multiple keys at once', async () => {
      await redisService.set('key1', 'value1');
      await redisService.set('key2', 'value2');

      const result = await redisService.delete('key1', 'key2');
      expect(result.success).toBe(true);
      expect(result.data).toBe(2);
    });
  });

  describe('Singleton Pattern', () => {
    it('should return the same instance', () => {
      const instance1 = RedisService.getInstance();
      const instance2 = RedisService.getInstance();

      expect(instance1).toBe(instance2);
    });
  });

  describe('Error Handling', () => {
    it('should handle operations gracefully when not connected', async () => {
      const disconnectedService = RedisService.getInstance();
      await disconnectedService.disconnect();

      const result = await disconnectedService.get('key');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();

      // Reconnect for other tests
      await redisService.connect();
    });
  });
});
