/**
 * Generic SDK Framework
 * A reusable, type-safe framework for building domain-specific SDKs
 */

// Core framework exports
export * from './core/EventEmitter.js';
export * from './core/BaseService.js';
export * from './core/BaseEngine.js';
export * from './entities/BaseEntity.js';
export * from './services/index.js';

// Infrastructure exports
export * from './persistence/index.js';
export * from './config/index.js';
export * from './logging/index.js';
export * from './di/index.js';
export * from './plugins/index.js';
export * from './state/index.js';

// Types
export * from './types/index.js';