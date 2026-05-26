/**
 * Dependency Injection Container
 * Provides automatic service resolution and lifecycle management
 */

export type ServiceLifetime = 'singleton' | 'scoped' | 'transient';
export type ServiceFactory<T = unknown> = (container: IServiceContainer) => T | Promise<T>;
export type ServiceConstructor<T = unknown> = new (...args: unknown[]) => T;

export interface IServiceDescriptor<T = unknown> {
  token: string | symbol;
  implementation?: ServiceConstructor<T> | ServiceFactory<T>;
  instance?: T;
  lifetime: ServiceLifetime;
  dependencies?: (string | symbol)[];
}

export interface IServiceContainer {
  register<T>(
    token: string | symbol,
    implementation: ServiceConstructor<T> | ServiceFactory<T>,
    lifetime?: ServiceLifetime
  ): void;
  registerInstance<T>(token: string | symbol, instance: T): void;
  resolve<T>(token: string | symbol): T;
  resolveAsync<T>(token: string | symbol): Promise<T>;
  has(token: string | symbol): boolean;
  dispose(): Promise<void>;
  createScope(): IServiceContainer;
}

/**
 * Service registration decorators
 */
export function Injectable(token?: string | symbol) {
  return function <T extends ServiceConstructor>(constructor: T) {
    const serviceToken = token || constructor.name;
    const reflectApi = (globalThis.Reflect as unknown) as ReflectMetadata;
    reflectApi.defineMetadata('service:token', serviceToken, constructor);
    reflectApi.defineMetadata('service:injectable', true, constructor);
    return constructor;
  };
}

export function Inject(token: string | symbol) {
  return function (target: unknown, propertyKey: string | symbol | undefined, parameterIndex: number) {
    const reflectApi = (globalThis.Reflect as unknown) as ReflectMetadata;
    const existingTokens = reflectApi.getMetadata('service:inject', target as object) || [];
    (existingTokens as unknown[])[parameterIndex] = token;
    reflectApi.defineMetadata('service:inject', existingTokens, target as object);
  };
}

/**
 * Main service container implementation
 */
export class ServiceContainer implements IServiceContainer {
  private services: Map<string | symbol, IServiceDescriptor> = new Map();
  private singletonInstances: Map<string | symbol, unknown> = new Map();
  private scopedInstances: Map<string | symbol, unknown> = new Map();
  private isDisposed = false;
  private parent?: ServiceContainer;

  constructor(parent?: ServiceContainer) {
    this.parent = parent;
  }

  register<T>(
    token: string | symbol,
    implementation: ServiceConstructor<T> | ServiceFactory<T>,
    lifetime: ServiceLifetime = 'singleton'
  ): void {
    if (this.isDisposed) {
      throw new Error('Container has been disposed');
    }

    const dependencies = this.extractDependencies(implementation);
    
    this.services.set(token, {
      token,
      implementation,
      lifetime,
      dependencies
    });
  }

  registerInstance<T>(token: string | symbol, instance: T): void {
    if (this.isDisposed) {
      throw new Error('Container has been disposed');
    }

    this.services.set(token, {
      token,
      instance,
      lifetime: 'singleton'
    });
    
    this.singletonInstances.set(token, instance);
  }

  resolve<T>(token: string | symbol): T {
    if (this.isDisposed) {
      throw new Error('Container has been disposed');
    }

    const descriptor = this.getDescriptor(token);
    if (!descriptor) {
      throw new Error(`Service not found: ${String(token)}`);
    }

    return this.createInstance(descriptor) as T;
  }

  async resolveAsync<T>(token: string | symbol): Promise<T> {
    if (this.isDisposed) {
      throw new Error('Container has been disposed');
    }

    const descriptor = this.getDescriptor(token);
    if (!descriptor) {
      throw new Error(`Service not found: ${String(token)}`);
    }

    const instance = this.createInstance(descriptor);
    return (instance instanceof Promise ? await instance : instance) as T;
  }

  has(token: string | symbol): boolean {
    return this.services.has(token) || (this.parent?.has(token) ?? false);
  }

  async dispose(): Promise<void> {
    if (this.isDisposed) return;

    this.isDisposed = true;

    // Dispose all instances that have dispose methods
    const instances = [
      ...this.singletonInstances.values(),
      ...this.scopedInstances.values()
    ];

    for (const instance of instances) {
      if (instance && typeof (instance as Record<string, unknown>).dispose === 'function') {
        try {
          await (instance as { dispose(): Promise<void> }).dispose();
        } catch (error) {
          console.error('Error disposing service:', error);
        }
      }
    }

    this.services.clear();
    this.singletonInstances.clear();
    this.scopedInstances.clear();
  }

  createScope(): IServiceContainer {
    return new ServiceContainer(this);
  }

  private getDescriptor(token: string | symbol): IServiceDescriptor | undefined {
    return this.services.get(token) || this.parent?.getDescriptor(token);
  }

  private createInstance(descriptor: IServiceDescriptor): unknown {
    // Return existing instance if available
    if (descriptor.instance) {
      return descriptor.instance;
    }

    // Check for existing instances based on lifetime
    if (descriptor.lifetime === 'singleton' && this.singletonInstances.has(descriptor.token)) {
      return this.singletonInstances.get(descriptor.token);
    }

    if (descriptor.lifetime === 'scoped' && this.scopedInstances.has(descriptor.token)) {
      return this.scopedInstances.get(descriptor.token);
    }

    // Create new instance
    const instance = this.instantiate(descriptor);

    // Store instance based on lifetime
    if (descriptor.lifetime === 'singleton') {
      this.singletonInstances.set(descriptor.token, instance);
    } else if (descriptor.lifetime === 'scoped') {
      this.scopedInstances.set(descriptor.token, instance);
    }

    return instance;
  }

  private instantiate(descriptor: IServiceDescriptor): unknown {
    if (!descriptor.implementation) {
      throw new Error(`No implementation found for service: ${String(descriptor.token)}`);
    }

    // Handle factory functions
    if (typeof descriptor.implementation === 'function' && !this.isConstructor(descriptor.implementation)) {
      return (descriptor.implementation as ServiceFactory)(this);
    }

    // Handle constructors
    const Constructor = descriptor.implementation as ServiceConstructor;
    const dependencies = this.resolveDependencies(descriptor.dependencies || []);
    
    return new Constructor(...dependencies);
  }

  private resolveDependencies(dependencies: (string | symbol)[]): unknown[] {
    return dependencies.map(token => this.resolve(token));
  }

  private extractDependencies(implementation: ServiceConstructor | ServiceFactory): (string | symbol)[] {
    const reflectApi = (globalThis.Reflect as unknown) as ReflectMetadata;
    
    // Check for decorator metadata
    const injectTokens = reflectApi.getMetadata('service:inject', implementation as object);
    if (injectTokens) {
      return (injectTokens as unknown[]).filter((token: unknown) => token !== undefined) as (string | symbol)[];
    }

    // Fallback to parameter types if available
    const paramTypes = reflectApi.getMetadata('design:paramtypes', implementation as object);
    if (paramTypes) {
      return (paramTypes as ServiceConstructor[]).map((type: ServiceConstructor, index: number) => {
        const token = reflectApi.getMetadata('service:token', type);
        return (token as string | symbol) || type.name || `param_${index}`;
      });
    }

    return [];
  }

  private isConstructor(func: unknown): boolean {
    return typeof func === 'function' && !!((func as ServiceConstructor).prototype?.constructor);
  }
}

/**
 * Global service locator (singleton container)
 * @deprecated Use ServiceContainer with @Injectable/@Inject decorators instead.
 * ServiceLocator is a global mutable singleton that hides dependencies and makes
 * testing hard — the opposite of what DI is for. It is kept for migration purposes
 * only and should not be used in new code.
 */
export class ServiceLocator {
  private static container: IServiceContainer = new ServiceContainer();

  static getContainer(): IServiceContainer {
    return ServiceLocator.container;
  }

  static setContainer(container: IServiceContainer): void {
    ServiceLocator.container = container;
  }

  static register<T>(
    token: string | symbol,
    implementation: ServiceConstructor<T> | ServiceFactory<T>,
    lifetime?: ServiceLifetime
  ): void {
    ServiceLocator.container.register(token, implementation, lifetime);
  }

  static registerInstance<T>(token: string | symbol, instance: T): void {
    ServiceLocator.container.registerInstance(token, instance);
  }

  static resolve<T>(token: string | symbol): T {
    return ServiceLocator.container.resolve<T>(token);
  }

  static has(token: string | symbol): boolean {
    return ServiceLocator.container.has(token);
  }
}

/**
 * Interface for reflection metadata
 */
interface ReflectMetadata {
  defineMetadata(metadataKey: string, metadataValue: unknown, target: object): void;
  getMetadata(metadataKey: string, target: object): unknown;
}

/**
 * Polyfill for reflection metadata (if not available)
 */
if (typeof globalThis.Reflect === 'undefined' || !((globalThis.Reflect as unknown) as ReflectMetadata).getMetadata) {
  const metadataMap = new WeakMap<object, Map<string, unknown>>();
  
  ((globalThis as unknown) as { Reflect: ReflectMetadata }).Reflect = {
    ...((globalThis as unknown as { Reflect?: ReflectMetadata }).Reflect || {}),
    defineMetadata(metadataKey: string, metadataValue: unknown, target: object) {
      if (!metadataMap.has(target)) {
        metadataMap.set(target, new Map());
      }
      metadataMap.get(target)!.set(metadataKey, metadataValue);
    },
    getMetadata(metadataKey: string, target: object) {
      const metadata = metadataMap.get(target);
      return metadata ? metadata.get(metadataKey) : undefined;
    }
  };
}

/**
 * Service tokens (symbols for better type safety)
 */
export const SERVICE_TOKENS = {
  Logger: Symbol('Logger'),
  ConfigManager: Symbol('ConfigManager'),
  Repository: Symbol('Repository'),
  EventEmitter: Symbol('EventEmitter'),
  HttpClient: Symbol('HttpClient'),
  Database: Symbol('Database')
} as const;