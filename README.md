# Generic SDK Framework

A template architecture extracted from a game engine that can be adapted for any domain-specific SDK.

## Core Architecture Patterns

### 1. **Entity-Service-Engine Pattern**
- **Entities**: Domain models with their own data and behavior
- **Services**: Business logic operations that work with entities  
- **Engine**: Central coordinator that orchestrates services

### 2. **Event-Driven Architecture**
- Decoupled components communicate via events
- Easy to extend without breaking existing code
- Reactive updates throughout the system

### 3. **Clean API Boundaries** 
- Zero business logic in client/UI layers
- All domain logic contained within SDK
- Pure presentation layers

### 4. **Service Composition**
- Engine composes services rather than inheriting
- Services are independent and testable
- Easy to add/remove functionality

## Folder Structure

```
src/
├── core/
│   ├── BaseEngine.ts          # Base engine class
│   ├── BaseService.ts         # Base service class
│   └── EventEmitter.ts        # Event system
├── di/
│   └── index.ts               # DI container, @Injectable/@Inject decorators, ServiceLocator
├── entities/
│   └── BaseEntity.ts          # Base entity class
├── logging/
│   └── index.ts               # Logging framework
├── persistence/
│   └── index.ts               # Persistence layer
├── plugins/
│   └── index.ts               # Plugin system and PluginManager
├── services/
│   ├── CRUDService.ts         # Generic CRUD service base
│   └── index.ts               # Service exports
├── state/
│   └── index.ts               # State management
└── types/
    └── index.ts               # Core type definitions
```

## Usage

1. Choose a domain (e-commerce, CRM, social, etc.)
2. Define your entities (User, Product, Order, etc.)
3. Create services for business operations
4. Compose services in your main engine
5. Export a clean API for consumers

## Benefits

- **Maintainable**: Business logic centralized
- **Testable**: Pure functions, no UI dependencies  
- **Flexible**: Swap UI frameworks without changing logic
- **Scalable**: Add features without breaking existing code
- **Reusable**: Same patterns work across domains