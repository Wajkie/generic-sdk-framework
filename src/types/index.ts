/**
 * Core type definitions for the Generic SDK Framework
 */

/**
 * Base entity interface - all domain entities should extend this
 */
export interface IEntity {
  readonly id: string;
  readonly createdAt: Date;
  updatedAt: Date;
}

/**
 * Base service interface - all services should implement this
 */
export interface IService {
  readonly name: string;
  initialize(): Promise<void> | void;
  cleanup(): Promise<void> | void;
}

/**
 * Event payload structure - consumer defines the data type
 */
export interface IEvent<TData = unknown> {
  readonly type: string;
  readonly timestamp: Date;
  readonly data?: TData;
  readonly source?: string;
}

/**
 * Engine configuration
 */
export interface IEngineConfig {
  readonly name: string;
  readonly version: string;
  readonly debug?: boolean;
  readonly services?: IService[];
}

/**
 * Service constructor type
 */
export type ServiceConstructor<T extends IService = IService> = new (...args: unknown[]) => T;

/**
 * Event listener function - consumer defines expected data type
 */
export type EventListener<TData = unknown> = (event: IEvent<TData>) => void | Promise<void>;

/**
 * Generic repository interface for data persistence
 */
export interface IRepository<T extends IEntity> {
  findById(id: string): Promise<T | null>;
  findAll(): Promise<T[]>;
  create(entity: Omit<T, 'id' | 'createdAt' | 'updatedAt'>): Promise<T>;
  update(id: string, updates: Partial<T>): Promise<T>;
  delete(id: string): Promise<void>;
}

/**
 * Query interface for complex data operations
 */
export interface IQuery<T> {
  where(field: keyof T, operator: 'eq' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains', value: unknown): IQuery<T>;
  orderBy(field: keyof T, direction?: 'asc' | 'desc'): IQuery<T>;
  limit(count: number): IQuery<T>;
  offset(count: number): IQuery<T>;
  execute(): Promise<T[]>;
}

/**
 * SDK State interface for managing application state
 */
export interface ISDKState {
  readonly isInitialized: boolean;
  readonly services: Map<string, IService>;
  readonly entities: Map<string, IEntity>;
}

/**
 * Error types specific to SDK operations
 */
export class SDKError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly service?: string
  ) {
    super(message);
    this.name = 'SDKError';
  }
}

export class ValidationError extends SDKError {
  constructor(message: string, service?: string) {
    super(message, 'VALIDATION_ERROR', service);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends SDKError {
  constructor(message: string, service?: string) {
    super(message, 'NOT_FOUND', service);
    this.name = 'NotFoundError';
  }
}

export class ConfigurationError extends SDKError {
  constructor(message: string, service?: string) {
    super(message, 'CONFIGURATION_ERROR', service);
    this.name = 'ConfigurationError';
  }
}