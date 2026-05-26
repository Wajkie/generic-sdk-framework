import { IEngineConfig, IService, ISDKState, ServiceConstructor } from '../types/index.js';
import { EventEmitter } from './EventEmitter.js';
import { BaseService } from './BaseService.js';

interface IServiceContainer {
  resolve<T>(token: string | symbol): T;
  registerInstance<T>(token: string | symbol, instance: T): void;
  has(token: string | symbol): boolean;
}

/**
 * Base Engine class that orchestrates all services
 * This is the main entry point for any SDK built with this framework
 */
export abstract class BaseEngine {
  protected events: EventEmitter;
  protected services: Map<string, IService> = new Map();
  protected config: IEngineConfig;
  protected isRunning = false;
  protected container?: IServiceContainer;

  constructor(config: IEngineConfig, container?: IServiceContainer) {
    this.config = config;
    this.container = container;
    this.events = new EventEmitter(config.debug);

    if (config.services) {
      for (const service of config.services) {
        this.registerService(service);
      }
    }
  }

  /**
   * Resolve a service by name, checking the DI container first when available.
   */
  resolveService<T extends IService>(name: string): T | undefined {
    if (this.container?.has(name)) {
      return this.container.resolve<T>(name);
    }
    return this.services.get(name) as T | undefined;
  }

  /**
   * Start the engine and initialize all services
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      throw new Error('Engine is already running');
    }

    try {
      await this.events.emit('engine:starting', { config: this.config });
      
      // Initialize all services in parallel
      const initPromises = Array.from(this.services.values()).map(service => {
        const result = service.initialize();
        return result instanceof Promise ? result : Promise.resolve(result);
      }).map(promise => promise.catch((error: unknown) => {
        console.error(`Failed to initialize service:`, error);
        throw error;
      }));
      
      await Promise.all(initPromises);
      
      // Perform engine-specific initialization
      await this.onStart();
      
      this.isRunning = true;
      await this.events.emit('engine:started', { 
        services: Array.from(this.services.keys()),
        config: this.config 
      });
      
      console.log(`[${this.config.name}] Engine started successfully with ${this.services.size} services`);
    } catch (error) {
      await this.events.emit('engine:error', { error, phase: 'startup' });
      throw error;
    }
  }

  /**
   * Stop the engine and cleanup all services
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    try {
      await this.events.emit('engine:stopping');
      
      // Cleanup all services
      const cleanupPromises = Array.from(this.services.values()).map(service => {
        const result = service.cleanup();
        return result instanceof Promise ? result : Promise.resolve(result);
      }).map(promise => promise.catch((error: unknown) => {
        console.error(`Failed to cleanup service:`, error);
      }));
      
      await Promise.all(cleanupPromises);
      
      // Perform engine-specific cleanup
      await this.onStop();
      
      this.isRunning = false;
      await this.events.emit('engine:stopped');
      
      console.log(`[${this.config.name}] Engine stopped successfully`);
    } catch (error) {
      await this.events.emit('engine:error', { error, phase: 'shutdown' });
      throw error;
    }
  }

  /**
   * Register a service with the engine
   */
  registerService<T extends IService>(service: T): void;
  registerService<T extends IService>(ServiceClass: ServiceConstructor<T>, ...args: unknown[]): void;
  registerService<T extends IService>(serviceOrClass: T | ServiceConstructor<T>, ...args: unknown[]): void {
    let service: T;
    
    if (typeof serviceOrClass === 'function') {
      // Inject shared emitter at construction time for BaseService subclasses.
      // BaseService constructor signature: (name: string, events?: EventEmitter, ...rest)
      if ((serviceOrClass as unknown as Function).prototype instanceof BaseService) {
        const [name, ...rest] = args as [string, ...unknown[]];
        service = new (serviceOrClass as unknown as new (name: string, events: EventEmitter, ...rest: unknown[]) => T)(name, this.events, ...rest);
      } else {
        service = new serviceOrClass(...args);
      }
    } else {
      // Pre-constructed instance: inject shared emitter now.
      // Any events emitted during construction fired on the service's own emitter.
      service = serviceOrClass;
      if (service instanceof BaseService) {
        service.events = this.events;
      }
    }

    if (this.services.has(service.name)) {
      throw new Error(`Service with name '${service.name}' is already registered`);
    }

    this.services.set(service.name, service);
    
    console.log(`[${this.config.name}] Registered service: ${service.name}`);
  }

  /**
   * Get a service by name
   */
  getService<T extends IService>(name: string): T | undefined {
    return this.services.get(name) as T;
  }

  /**
   * Get a service by constructor
   */
  getServiceByType<T extends IService>(ServiceClass: ServiceConstructor<T>): T | undefined {
    for (const service of this.services.values()) {
      if (service instanceof ServiceClass) {
        return service as T;
      }
    }
    return undefined;
  }

  /**
   * Check if the engine is running
   */
  isEngineRunning(): boolean {
    return this.isRunning;
  }

  /**
   * Get the global event emitter
   */
  getEventEmitter(): EventEmitter {
    return this.events;
  }

  /**
   * Get engine configuration
   */
  getConfig(): IEngineConfig {
    return { ...this.config };
  }

  /**
   * Get current engine state
   */
  getState(): ISDKState {
    return {
      isInitialized: this.isRunning,
      services: new Map(this.services),
      entities: new Map() // Override in subclasses if needed
    };
  }

  /**
   * Override this method for engine-specific startup logic
   */
  protected async onStart(): Promise<void> {
    // Default implementation does nothing
  }

  /**
   * Override this method for engine-specific shutdown logic
   */
  protected async onStop(): Promise<void> {
    // Default implementation does nothing
  }

  /**
   * Validate that the engine is running
   */
  protected validateRunning(): void {
    if (!this.isRunning) {
      throw new Error(`Engine ${this.config.name} is not running`);
    }
  }
}