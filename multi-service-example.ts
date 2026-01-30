/**
 * Example: Using Redis Service across multiple microservices
 * This demonstrates how keys can be consumed and used from any service
 */

import RedisService from './redis-service';
import { getRedisConfig } from './redis-config';

// ============================================================================
// SERVICE 1: User Service
// ============================================================================
export class UserService {
  private redis: RedisService;
  private readonly KEY_PREFIX = 'user';

  constructor() {
    // Get the singleton instance - it will be created if not exists
    this.redis = RedisService.getInstance(getRedisConfig());
  }

  async initialize() {
    await this.redis.connect();
  }

  async createUser(userId: string, userData: any) {
    const key = `${this.KEY_PREFIX}:${userId}`;
    
    // Store user data with 24 hour cache
    const result = await this.redis.set(key, userData, { ttl: 86400 });
    
    if (result.success) {
      console.log(`[UserService] User ${userId} created and cached`);
    }
    
    return result;
  }

  async getUser(userId: string) {
    const key = `${this.KEY_PREFIX}:${userId}`;
    const result = await this.redis.get(key);
    
    if (result.success && result.data) {
      console.log(`[UserService] User ${userId} retrieved from cache`);
      return result.data;
    }
    
    // If not in cache, fetch from database (simulated)
    console.log(`[UserService] Cache miss for user ${userId}, fetching from DB`);
    const userData = await this.fetchFromDatabase(userId);
    
    // Cache for next time
    await this.redis.set(key, userData, { ttl: 86400 });
    
    return userData;
  }

  async invalidateUser(userId: string) {
    const key = `${this.KEY_PREFIX}:${userId}`;
    await this.redis.delete(key);
    console.log(`[UserService] User ${userId} cache invalidated`);
  }

  private async fetchFromDatabase(userId: string) {
    // Simulate database fetch
    return {
      id: userId,
      name: 'John Doe',
      email: 'john@example.com',
      createdAt: new Date().toISOString(),
    };
  }
}

// ============================================================================
// SERVICE 2: Authentication Service
// ============================================================================
export class AuthService {
  private redis: RedisService;
  private readonly SESSION_PREFIX = 'session';
  private readonly SESSION_TTL = 3600; // 1 hour

  constructor() {
    // Gets the SAME instance that UserService uses
    this.redis = RedisService.getInstance();
  }

  async createSession(userId: string, metadata: any) {
    const sessionId = `${this.SESSION_PREFIX}:${userId}:${Date.now()}`;
    
    const sessionData = {
      userId,
      createdAt: Date.now(),
      ...metadata,
    };

    const result = await this.redis.set(sessionId, sessionData, {
      ttl: this.SESSION_TTL,
    });

    if (result.success) {
      console.log(`[AuthService] Session created for user ${userId}`);
    }

    return sessionId;
  }

  async validateSession(sessionId: string) {
    const result = await this.redis.get(sessionId);
    
    if (result.success && result.data) {
      console.log(`[AuthService] Valid session found`);
      // Refresh session TTL
      await this.redis.expire(sessionId, this.SESSION_TTL);
      return result.data;
    }

    console.log(`[AuthService] Invalid or expired session`);
    return null;
  }

  async logout(sessionId: string) {
    await this.redis.delete(sessionId);
    console.log(`[AuthService] Session logged out`);
  }

  async getUserSessions(userId: string) {
    const pattern = `${this.SESSION_PREFIX}:${userId}:*`;
    const keys = await this.redis.keys(pattern);
    
    if (keys.success) {
      console.log(`[AuthService] Found ${keys.data?.length || 0} sessions for user ${userId}`);
      return keys.data || [];
    }
    
    return [];
  }
}

// ============================================================================
// SERVICE 3: Analytics Service
// ============================================================================
export class AnalyticsService {
  private redis: RedisService;
  private readonly ANALYTICS_PREFIX = 'analytics';

  constructor() {
    // Gets the SAME instance that other services use
    this.redis = RedisService.getInstance();
  }

  async trackPageView(userId: string, page: string) {
    const key = `${this.ANALYTICS_PREFIX}:page_views:${page}:${this.getToday()}`;
    
    // Increment page view counter
    const result = await this.redis.increment(key);
    
    if (result.success) {
      console.log(`[AnalyticsService] Page view tracked: ${page} = ${result.data}`);
    }

    // Set expiration to 30 days
    await this.redis.expire(key, 2592000);
  }

  async trackUserAction(userId: string, action: string) {
    const key = `${this.ANALYTICS_PREFIX}:user_actions:${userId}`;
    
    // Get existing actions
    const result = await this.redis.get<string[]>(key);
    const actions = result.data || [];
    
    // Add new action
    actions.push(`${action}:${Date.now()}`);
    
    // Keep only last 100 actions
    const recentActions = actions.slice(-100);
    
    await this.redis.set(key, recentActions, { ttl: 604800 }); // 7 days
    console.log(`[AnalyticsService] User action tracked: ${action}`);
  }

  async getPageViews(page: string) {
    const key = `${this.ANALYTICS_PREFIX}:page_views:${page}:${this.getToday()}`;
    const result = await this.redis.get<string>(key, false);
    
    return parseInt(result.data || '0', 10);
  }

  private getToday() {
    return new Date().toISOString().split('T')[0];
  }
}

// ============================================================================
// SERVICE 4: Notification Service
// ============================================================================
export class NotificationService {
  private redis: RedisService;
  private readonly NOTIFICATION_PREFIX = 'notification';

  constructor() {
    this.redis = RedisService.getInstance();
  }

  async sendNotification(userId: string, message: string) {
    const key = `${this.NOTIFICATION_PREFIX}:${userId}`;
    
    // Get existing notifications
    const result = await this.redis.get<any[]>(key);
    const notifications = result.data || [];
    
    // Add new notification
    notifications.push({
      id: Date.now(),
      message,
      timestamp: new Date().toISOString(),
      read: false,
    });

    // Store with 30 day TTL
    await this.redis.set(key, notifications, { ttl: 2592000 });
    console.log(`[NotificationService] Notification sent to user ${userId}`);
  }

  async getUnreadNotifications(userId: string) {
    const key = `${this.NOTIFICATION_PREFIX}:${userId}`;
    const result = await this.redis.get<any[]>(key);
    
    if (result.success && result.data) {
      const unread = result.data.filter(n => !n.read);
      console.log(`[NotificationService] ${unread.length} unread notifications for user ${userId}`);
      return unread;
    }

    return [];
  }

  async markAsRead(userId: string, notificationId: number) {
    const key = `${this.NOTIFICATION_PREFIX}:${userId}`;
    const result = await this.redis.get<any[]>(key);
    
    if (result.success && result.data) {
      const notifications = result.data.map(n => 
        n.id === notificationId ? { ...n, read: true } : n
      );
      
      await this.redis.set(key, notifications, { ttl: 2592000 });
      console.log(`[NotificationService] Notification ${notificationId} marked as read`);
    }
  }
}

// ============================================================================
// DEMONSTRATION: Using all services together
// ============================================================================
export async function demonstrateMultiServiceUsage() {
  console.log('\n=== Multi-Service Redis Usage Demonstration ===\n');

  // Initialize services (all share the same Redis instance)
  const userService = new UserService();
  const authService = new AuthService();
  const analyticsService = new AnalyticsService();
  const notificationService = new NotificationService();

  // Initialize connection (only needs to be done once)
  await userService.initialize();

  // Scenario 1: User registers
  console.log('\n--- Scenario 1: User Registration ---');
  await userService.createUser('user123', {
    name: 'Alice Johnson',
    email: 'alice@example.com',
    role: 'user',
  });

  // Scenario 2: User logs in (creates session)
  console.log('\n--- Scenario 2: User Login ---');
  const sessionId = await authService.createSession('user123', {
    ip: '192.168.1.1',
    userAgent: 'Mozilla/5.0',
  });

  // Scenario 3: Track user activity
  console.log('\n--- Scenario 3: Track Activity ---');
  await analyticsService.trackPageView('user123', '/dashboard');
  await analyticsService.trackPageView('user123', '/dashboard');
  await analyticsService.trackUserAction('user123', 'clicked_button');

  // Scenario 4: Send notification
  console.log('\n--- Scenario 4: Send Notification ---');
  await notificationService.sendNotification('user123', 'Welcome to our platform!');

  // Scenario 5: Another service reads user data
  console.log('\n--- Scenario 5: Cross-Service Data Access ---');
  const userData = await userService.getUser('user123');
  console.log('User data accessed by another service:', userData);

  // Scenario 6: Validate session from another service
  console.log('\n--- Scenario 6: Session Validation ---');
  const session = await authService.validateSession(sessionId);
  console.log('Session valid:', session !== null);

  // Scenario 7: Check analytics
  console.log('\n--- Scenario 7: Get Analytics ---');
  const views = await analyticsService.getPageViews('/dashboard');
  console.log(`Dashboard views today: ${views}`);

  // Scenario 8: Get notifications
  console.log('\n--- Scenario 8: Get Notifications ---');
  const notifications = await notificationService.getUnreadNotifications('user123');
  console.log(`Unread notifications: ${notifications.length}`);

  // Scenario 9: Get all user sessions
  console.log('\n--- Scenario 9: List All Sessions ---');
  const sessions = await authService.getUserSessions('user123');
  console.log(`Active sessions: ${sessions.length}`);

  // Scenario 10: Clean up
  console.log('\n--- Scenario 10: Clean Up ---');
  await authService.logout(sessionId);
  await userService.invalidateUser('user123');

  console.log('\n=== Demonstration Complete ===\n');

  // Show that all services used the same Redis instance
  const redis = RedisService.getInstance();
  console.log('Redis instance is ready:', redis.isReady());
  
  // Disconnect
  await redis.disconnect();
}

// Run the demonstration if this file is executed directly
if (require.main === module) {
  demonstrateMultiServiceUsage().catch(console.error);
}
