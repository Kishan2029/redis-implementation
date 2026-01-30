import Redis, { RedisOptions } from "ioredis";

/**
 * Configuration interface for Redis connection
 */
export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
  retryStrategy?: (times: number) => number | void;
  maxRetriesPerRequest?: number;
  enableReadyCheck?: boolean;
  connectTimeout?: number;
}

/**
 * Options for setting values in Redis
 */
export interface SetOptions {
  ttl?: number; // Time to live in seconds
  nx?: boolean; // Only set if key doesn't exist
  xx?: boolean; // Only set if key exists
}

/**
 * Result interface for Redis operations
 */
export interface RedisOperationResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Custom error class for Redis operations
 */
export class RedisServiceError extends Error {
  constructor(
    message: string,
    public readonly operation: string,
    public readonly originalError?: Error,
  ) {
    super(message);
    this.name = "RedisServiceError";
    Object.setPrototypeOf(this, RedisServiceError.prototype);
  }
}

/**
 * Production-ready Redis Service with singleton pattern
 * Provides type-safe methods for Redis operations with proper error handling
 */
export class RedisService {
  private static instance: RedisService;
  private client: Redis;
  private isConnected: boolean = false;
  private readonly keyPrefix: string;

  private constructor(config: RedisConfig) {
    this.keyPrefix = config.keyPrefix || "";

    const redisOptions: RedisOptions = {
      host: config.host,
      port: config.port,
      password: config.password,
      db: config.db || 0,
      retryStrategy: config.retryStrategy || this.defaultRetryStrategy,
      maxRetriesPerRequest: config.maxRetriesPerRequest || 3,
      enableReadyCheck: config.enableReadyCheck ?? true,
      connectTimeout: config.connectTimeout || 10000,
      lazyConnect: true,
      showFriendlyErrorStack: process.env.NODE_ENV !== "production",
    };

    this.client = new Redis(redisOptions);
    this.setupEventHandlers();
  }

  /**
   * Get singleton instance of RedisService
   */
  public static getInstance(config?: RedisConfig): RedisService {
    if (!RedisService.instance) {
      if (!config) {
        throw new RedisServiceError(
          "Redis configuration required for first initialization",
          "getInstance",
        );
      }
      RedisService.instance = new RedisService(config);
    }
    return RedisService.instance;
  }

  /**
   * Default retry strategy for Redis connection
   */
  private defaultRetryStrategy(times: number): number | void {
    const delay = Math.min(times * 50, 2000);
    if (times > 10) {
      return undefined; // Stop retrying after 10 attempts
    }
    return delay;
  }

  /**
   * Setup event handlers for Redis client
   */
  private setupEventHandlers(): void {
    this.client.on("connect", () => {
      console.log("[Redis] Connection established");
    });

    this.client.on("ready", () => {
      this.isConnected = true;
      console.log("[Redis] Client ready");
    });

    this.client.on("error", (error) => {
      console.error("[Redis] Connection error:", error);
      this.isConnected = false;
    });

    this.client.on("close", () => {
      console.log("[Redis] Connection closed");
      this.isConnected = false;
    });

    this.client.on("reconnecting", () => {
      console.log("[Redis] Reconnecting...");
    });
  }

  /**
   * Connect to Redis server
   */
  public async connect(): Promise<void> {
    try {
      await this.client.connect();
    } catch (error) {
      throw new RedisServiceError(
        "Failed to connect to Redis",
        "connect",
        error as Error,
      );
    }
  }

  /**
   * Disconnect from Redis server
   */
  public async disconnect(): Promise<void> {
    try {
      await this.client.quit();
      this.isConnected = false;
    } catch (error) {
      throw new RedisServiceError(
        "Failed to disconnect from Redis",
        "disconnect",
        error as Error,
      );
    }
  }

  /**
   * Check if Redis client is connected
   */
  public isReady(): boolean {
    return this.isConnected && this.client.status === "ready";
  }

  /**
   * Get full key with prefix
   */
  private getFullKey(key: string): string {
    return this.keyPrefix ? `${this.keyPrefix}:${key}` : key;
  }

  /**
   * Set a value in Redis with optional TTL and conditions
   */
  public async set<T = any>(
    key: string,
    value: T,
    options?: SetOptions,
  ): Promise<RedisOperationResult<boolean>> {
    try {
      if (!this.isReady()) {
        throw new Error("Redis client is not ready");
      }

      const fullKey = this.getFullKey(key);
      const serializedValue =
        typeof value === "string" ? value : JSON.stringify(value);

      let result: string | null;

      if (options?.ttl) {
        if (options.nx) {
          result = await this.client.set(
            fullKey,
            serializedValue,
            "EX",
            options.ttl,
            "NX",
          );
        } else if (options.xx) {
          result = await this.client.set(
            fullKey,
            serializedValue,
            "EX",
            options.ttl,
            "XX",
          );
        } else {
          result = await this.client.setex(
            fullKey,
            options.ttl,
            serializedValue,
          );
        }
      } else {
        if (options?.nx) {
          result = await this.client.set(fullKey, serializedValue, "NX");
        } else if (options?.xx) {
          result = await this.client.set(fullKey, serializedValue, "XX");
        } else {
          result = await this.client.set(fullKey, serializedValue);
        }
      }

      return {
        success: result === "OK" || result === fullKey,
        data: true,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error(`[Redis] Error setting key "${key}":`, error);

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Get a value from Redis
   */
  public async get<T = any>(
    key: string,
    parseJson: boolean = true,
  ): Promise<RedisOperationResult<T | null>> {
    try {
      if (!this.isReady()) {
        throw new Error("Redis client is not ready");
      }

      const fullKey = this.getFullKey(key);
      const value = await this.client.get(fullKey);

      if (value === null) {
        return {
          success: true,
          data: null,
        };
      }

      let parsedValue: T;
      if (parseJson) {
        try {
          parsedValue = JSON.parse(value);
        } catch {
          parsedValue = value as T;
        }
      } else {
        parsedValue = value as T;
      }

      return {
        success: true,
        data: parsedValue,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error(`[Redis] Error getting key "${key}":`, error);

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Get all keys matching a pattern
   */
  public async keys(pattern: string): Promise<RedisOperationResult<string[]>> {
    try {
      if (!this.isReady()) {
        throw new Error("Redis client is not ready");
      }

      const fullPattern = this.getFullKey(pattern);
      const keys = await this.client.keys(fullPattern);

      const cleanKeys = this.keyPrefix
        ? keys.map((key) => key.replace(`${this.keyPrefix}:`, ""))
        : keys;

      return {
        success: true,
        data: cleanKeys,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error(
        `[Redis] Error getting keys with pattern "${pattern}":`,
        error,
      );

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Delete one or more keys
   */
  public async delete(
    ...keys: string[]
  ): Promise<RedisOperationResult<number>> {
    try {
      if (!this.isReady()) {
        throw new Error("Redis client is not ready");
      }

      const fullKeys = keys.map((key) => this.getFullKey(key));
      const deletedCount = await this.client.del(...fullKeys);

      return {
        success: true,
        data: deletedCount,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error("[Redis] Error deleting keys:", error);

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Increment a numeric value stored at key
   */
  public async increment(
    key: string,
    amount: number = 1,
  ): Promise<RedisOperationResult<number>> {
    try {
      if (!this.isReady()) {
        throw new Error("Redis client is not ready");
      }

      const fullKey = this.getFullKey(key);
      const newValue = await this.client.incrby(fullKey, amount);

      return {
        success: true,
        data: newValue,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error(`[Redis] Error incrementing key "${key}":`, error);

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Set a time-to-live (TTL) on a key in seconds
   */
  public async expire(
    key: string,
    ttlSeconds: number,
  ): Promise<RedisOperationResult<boolean>> {
    try {
      if (!this.isReady()) {
        throw new Error("Redis client is not ready");
      }

      const fullKey = this.getFullKey(key);
      const result = await this.client.expire(fullKey, ttlSeconds);

      return {
        success: result === 1,
        data: result === 1,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      console.error(`[Redis] Error setting TTL for key "${key}":`, error);

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  public getClient(): Redis {
    return this.client;
  }
}

export default RedisService;
