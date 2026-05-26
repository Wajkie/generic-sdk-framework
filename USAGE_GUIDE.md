# Generic SDK Framework - Usage Guide

## Quick Start

### 1. Define Your Domain Entities

```typescript
import { BaseEntity } from './src/entities/BaseEntity.js';

export class User extends BaseEntity {
  constructor(
    public name: string,
    public email: string,
    id?: string
  ) {
    super(id);
  }

  clone(updates?: Partial<User>): User {
    const cloned = new User(this.name, this.email, this.id);
    return Object.assign(cloned, updates);
  }

  validate(): boolean {
    return super.validate() && 
           this.email.includes('@') && 
           this.name.length > 0;
  }
}
```

### 2. Create Your Services

```typescript
import { BaseService } from './src/core/BaseService.js';

export class UserService extends BaseService {
  private users: Map<string, User> = new Map();

  constructor() {
    super('UserService');
  }

  async createUser(name: string, email: string): Promise<User> {
    this.validateReady();
    
    const user = new User(name, email);
    if (!user.validate()) {
      throw new ValidationError('Invalid user data');
    }
    
    this.users.set(user.id, user);
    await this.emitEvent('user:created', { user: user.toJSON() });
    
    return user;
  }

  async getUser(id: string): Promise<User | undefined> {
    this.validateReady();
    return this.users.get(id);
  }
}
```

### 3. Build Your Engine

```typescript
import { BaseEngine } from './src/core/BaseEngine.js';

export class MySDK extends BaseEngine {
  constructor() {
    super({
      name: 'My SDK',
      version: '1.0.0',
      services: [new UserService()]
    });
  }

  protected async onStart(): Promise<void> {
    console.log('🚀 My SDK is ready!');
  }

  // Convenience methods
  async createUser(name: string, email: string) {
    const userService = this.getServiceByType(UserService)!;
    return await userService.createUser(name, email);
  }
}
```

### 4. Use Your SDK

```typescript
// Subscribe before starting so no events are missed
const sdk = new MySDK();
sdk.getEventEmitter().on('user:created', (event) => {
  console.log('New user:', event.data.user);
});

await sdk.start();

// Use it
const user = await sdk.createUser('John Doe', 'john@example.com');

// Clean up
await sdk.stop();
```

## Architecture Patterns

### Entity-Service-Engine Pattern

```
┌─────────────────┐
│     Engine      │  ← Orchestrates everything
│   (Your SDK)    │
└─────────────────┘
         │
         ▼
┌─────────────────┐
│    Services     │  ← Business logic
│  (UserService)  │
└─────────────────┘
         │
         ▼
┌─────────────────┐
│    Entities     │  ← Data models
│     (User)      │
└─────────────────┘
```

### Event Flow

```
User Action → Service Method → Entity Update → Event Emission → Reactive Updates
```

## Best Practices

### 1. Keep Entities Pure
- Only domain logic in entities
- No external dependencies
- Immutable where possible

### 2. Services Handle Operations
- All business logic in services
- Validate inputs
- Emit meaningful events

### 3. Engine Coordinates
- Register all services
- Provide convenience methods
- Handle cross-cutting concerns

### 4. Events Enable Reactions
- Emit events for all important state changes
- Use descriptive event names
- Include relevant data in events

## Common Patterns

### Repository Pattern
```typescript
export interface IUserRepository {
  save(user: User): Promise<void>;
  findById(id: string): Promise<User | null>;
  findAll(): Promise<User[]>;
}

export class UserService extends BaseService {
  constructor(private repo: IUserRepository) {
    super('UserService');
  }
}
```

### Query Pattern
```typescript
// Use findMany() with an options object for filtering and ordering
const users = await userService.findMany(
  { status: 'active' },              // query (override applyQuery to filter)
  { orderBy: 'createdAt', orderDirection: 'desc', limit: 10 }
);
```

### Plugin Pattern
```typescript
import { IPlugin, IPluginContext, IPluginMetadata } from './src/plugins/index.js';

export class MyPlugin implements IPlugin {
  readonly metadata: IPluginMetadata = {
    name: 'my-plugin',
    version: '1.0.0',
  };

  async initialize(context: IPluginContext): Promise<void> {
    context.log.info('Plugin initialized');
  }

  async start(context: IPluginContext): Promise<void> {
    context.emit('ready', { plugin: this.metadata.name });
  }

  async stop(): Promise<void> {
    // cleanup
  }
}
```

### Dependency Injection Pattern
```typescript
import { ServiceContainer, Injectable, Inject, SERVICE_TOKENS } from './src/di/index.js';

@Injectable('UserService')
class UserService {
  constructor(
    @Inject(SERVICE_TOKENS.Logger) private logger: ILogger
  ) {}
}

const container = new ServiceContainer();
container.register(SERVICE_TOKENS.Logger, LoggerFactory);
container.register('UserService', UserService);

const userService = container.resolve<UserService>('UserService');
```

## Examples by Domain

### E-commerce
- **Entities**: Product, Order, Customer, Cart
- **Services**: ProductService, OrderService, PaymentService
- **Events**: product:out_of_stock, order:placed, payment:completed

### CRM
- **Entities**: Contact, Deal, Company, Activity
- **Services**: ContactService, DealService, EmailService
- **Events**: deal:won, contact:created, email:sent

### Social Media
- **Entities**: User, Post, Comment, Like
- **Services**: UserService, PostService, FeedService
- **Events**: post:liked, user:followed, comment:added

### Content Management
- **Entities**: Article, Media, Category, Tag
- **Services**: ContentService, MediaService, SearchService  
- **Events**: content:published, media:uploaded, search:performed

## Testing Your SDK

```typescript
describe('UserService', () => {
  let engine: MySDK;
  let userService: UserService;

  beforeEach(async () => {
    engine = new MySDK();
    await engine.start();
    userService = engine.getServiceByType(UserService)!;
  });

  afterEach(async () => {
    await engine.stop();
  });

  it('should create a user', async () => {
    const user = await userService.createUser('John', 'john@example.com');
    expect(user.name).toBe('John');
    expect(user.validate()).toBe(true);
  });
});
```

## Performance Considerations

1. **Service Initialization**: Keep initialization fast
2. **Event Handling**: Don't block event emission with heavy operations
3. **Memory Management**: Clean up listeners in service cleanup
4. **Batch Operations**: Provide batch APIs for bulk operations

## Error Handling

```typescript
import { SDKError, ValidationError, NotFoundError } from './types/index.js';

try {
  await sdk.createUser('', 'invalid-email');
} catch (error) {
  if (error instanceof ValidationError) {
    console.log('Validation failed:', error.message);
  } else if (error instanceof NotFoundError) {
    console.log('Resource not found:', error.message);
  } else if (error instanceof SDKError) {
    console.log('SDK error:', error.code, error.message);
  }
}
```

This framework gives you enterprise-grade architecture patterns that scale from simple libraries to complex business systems! 🚀