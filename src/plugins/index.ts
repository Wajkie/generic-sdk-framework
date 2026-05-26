/**
 * Plugin System Architecture
 * Provides dynamic extension and modular architecture support
 */

export type PluginPhase = 'initialize' | 'configure' | 'start' | 'stop' | 'destroy';
export type PluginHookResult<T = unknown> = T | Promise<T> | void;

export interface IPluginMetadata {
  name: string;
  version: string;
  author?: string;
  description?: string;
  dependencies?: string[];
  optionalDependencies?: string[];
  tags?: string[];
}

export interface IPluginContext {
  getService<T>(token: string | symbol): T;
  registerService<T>(token: string | symbol, implementation: T): void;
  emit(event: string, data?: unknown): void;
  on(event: string, handler: (data?: unknown) => void): void;
  off(event: string, handler: (data?: unknown) => void): void;
  getConfig<T>(key: string, defaultValue?: T): T;
  setConfig(key: string, value: unknown): void;
  log: {
    debug(message: string, meta?: Record<string, unknown>): void;
    info(message: string, meta?: Record<string, unknown>): void;
    warn(message: string, meta?: Record<string, unknown>): void;
    error(message: string | Error, meta?: Record<string, unknown>): void;
  };
}

export interface IPluginHooks {
  'before:initialize'?: () => PluginHookResult;
  'after:initialize'?: () => PluginHookResult;
  'before:configure'?: (config: Record<string, unknown>) => PluginHookResult;
  'after:configure'?: (config: Record<string, unknown>) => PluginHookResult;
  'before:start'?: () => PluginHookResult;
  'after:start'?: () => PluginHookResult;
  'before:stop'?: () => PluginHookResult;
  'after:stop'?: () => PluginHookResult;
  'before:destroy'?: () => PluginHookResult;
  'after:destroy'?: () => PluginHookResult;
}

export interface IPlugin {
  readonly metadata: IPluginMetadata;
  initialize?(context: IPluginContext): Promise<void> | void;
  configure?(config: Record<string, unknown>): Promise<void> | void;
  start?(context: IPluginContext): Promise<void> | void;
  stop?(): Promise<void> | void;
  destroy?(): Promise<void> | void;
  hooks?: IPluginHooks;
}

export interface IPluginManager {
  register(plugin: IPlugin): void;
  registerFromModule(moduleId: string): Promise<void>;
  unregister(pluginName: string): Promise<void>;
  getPlugin(name: string): IPlugin | undefined;
  getLoadedPlugins(): IPlugin[];
  isLoaded(name: string): boolean;
  start(name?: string): Promise<void>;
  stop(name?: string): Promise<void>;
  executeHook<T>(hook: keyof IPluginHooks, ...args: unknown[]): Promise<T[]>;
  dispose(): Promise<void>;
}

export enum PluginState {
  Registered = 'registered',
  Initialized = 'initialized',
  Configured = 'configured',
  Started = 'started',
  Stopped = 'stopped',
  Failed = 'failed'
}

interface IPluginDescriptor {
  plugin: IPlugin;
  state: PluginState;
  context: IPluginContext;
  config: Record<string, unknown>;
  error?: Error;
  loadTime?: number;
  startTime?: number;
}

/**
 * Main plugin manager implementation
 */
export class PluginManager implements IPluginManager {
  private plugins: Map<string, IPluginDescriptor> = new Map();
  private dependencyGraph: Map<string, Set<string>> = new Map();
  private isDisposed = false;

  constructor(
    private serviceContainer?: { 
      resolve<T>(token: string | symbol): T;
      registerInstance<T>(token: string | symbol, instance: T): void;
    },
    private eventEmitter?: {
      emit(event: string, data?: unknown): void;
      on(event: string, handler: (data?: unknown) => void): void;
      off(event: string, handler: (data?: unknown) => void): void;
    },
    private configManager?: {
      get<T>(key: string, defaultValue?: T): T;
      set(key: string, value: unknown): void;
    },
    private logger?: {
      debug(message: string, meta?: Record<string, unknown>): void;
      info(message: string, meta?: Record<string, unknown>): void;
      warn(message: string, meta?: Record<string, unknown>): void;
      error(message: string | Error, meta?: Record<string, unknown>): void;
    }
  ) {}

  register(plugin: IPlugin): void {
    if (this.isDisposed) {
      throw new Error('PluginManager has been disposed');
    }

    const { name } = plugin.metadata;
    
    if (this.plugins.has(name)) {
      throw new Error(`Plugin '${name}' is already registered`);
    }

    // Validate dependencies
    this.validateDependencies(plugin.metadata);

    const context = this.createPluginContext(name);
    
    const descriptor: IPluginDescriptor = {
      plugin,
      state: PluginState.Registered,
      context,
      config: {},
      loadTime: Date.now()
    };

    this.plugins.set(name, descriptor);
    this.buildDependencyGraph(plugin.metadata);

    this.logger?.info(`Plugin '${name}' registered successfully`, {
      version: plugin.metadata.version,
      dependencies: plugin.metadata.dependencies
    });
  }

  async registerFromModule(moduleId: string): Promise<void> {
    try {
      // Dynamic import for plugin modules
      const module = await import(moduleId);
      const plugin = module.default || module.plugin || module;
      
      if (!this.isValidPlugin(plugin)) {
        throw new Error(`Module '${moduleId}' does not export a valid plugin`);
      }

      this.register(plugin);
    } catch (error) {
      this.logger?.error(`Failed to load plugin from module '${moduleId}'`, { error });
      throw error;
    }
  }

  async unregister(pluginName: string): Promise<void> {
    const descriptor = this.plugins.get(pluginName);
    if (!descriptor) {
      return;
    }

    // Check if other plugins depend on this one
    const dependents = this.getDependents(pluginName);
    if (dependents.length > 0) {
      throw new Error(
        `Cannot unregister plugin '${pluginName}'. It is required by: ${dependents.join(', ')}`
      );
    }

    if (descriptor.state === PluginState.Started) {
      await this.stopPlugin(pluginName);
    }

    this.plugins.delete(pluginName);
    this.dependencyGraph.delete(pluginName);

    this.logger?.info(`Plugin '${pluginName}' unregistered`);
  }

  getPlugin(name: string): IPlugin | undefined {
    return this.plugins.get(name)?.plugin;
  }

  getLoadedPlugins(): IPlugin[] {
    return Array.from(this.plugins.values()).map(d => d.plugin);
  }

  isLoaded(name: string): boolean {
    const descriptor = this.plugins.get(name);
    return descriptor ? descriptor.state !== PluginState.Failed : false;
  }

  async start(name?: string): Promise<void> {
    if (name) {
      await this.startPlugin(name);
    } else {
      await this.startAllPlugins();
    }
  }

  async stop(name?: string): Promise<void> {
    if (name) {
      await this.stopPlugin(name);
    } else {
      await this.stopAllPlugins();
    }
  }

  async executeHook<T>(hook: keyof IPluginHooks, ...args: unknown[]): Promise<T[]> {
    const results: T[] = [];
    
    for (const descriptor of this.plugins.values()) {
      if (descriptor.state !== PluginState.Started) {
        continue;
      }

      const hookHandler = descriptor.plugin.hooks?.[hook];
      if (typeof hookHandler === 'function') {
        try {
          const result = await (hookHandler as (...args: unknown[]) => unknown).call(descriptor.plugin, ...args);
          if (result !== undefined) {
            results.push(result as T);
          }
        } catch (error) {
          this.logger?.error(`Hook '${hook}' failed for plugin '${descriptor.plugin.metadata.name}'`, {
            error,
            plugin: descriptor.plugin.metadata.name
          });
        }
      }
    }

    return results;
  }

  async dispose(): Promise<void> {
    if (this.isDisposed) return;

    this.isDisposed = true;
    await this.stopAllPlugins();

    // Destroy all plugins
    for (const [name, descriptor] of this.plugins) {
      try {
        if (descriptor.plugin.destroy) {
          await descriptor.plugin.destroy();
        }
        descriptor.state = PluginState.Stopped;
      } catch (error) {
        this.logger?.error(`Failed to destroy plugin '${name}'`, { error });
      }
    }

    this.plugins.clear();
    this.dependencyGraph.clear();
  }

  private async startAllPlugins(): Promise<void> {
    // Start plugins in dependency order
    const sortedPlugins = this.topologicalSort();
    
    for (const pluginName of sortedPlugins) {
      await this.startPlugin(pluginName);
    }
  }

  private async stopAllPlugins(): Promise<void> {
    // Stop plugins in reverse dependency order
    const sortedPlugins = this.topologicalSort().reverse();
    
    for (const pluginName of sortedPlugins) {
      await this.stopPlugin(pluginName);
    }
  }

  private async startPlugin(name: string): Promise<void> {
    const descriptor = this.plugins.get(name);
    if (!descriptor) {
      throw new Error(`Plugin '${name}' not found`);
    }

    if (descriptor.state === PluginState.Started) {
      return; // Already started
    }

    if (descriptor.state === PluginState.Failed) {
      throw new Error(`Plugin '${name}' is in failed state`);
    }

    try {
      // Start dependencies first
      const dependencies = descriptor.plugin.metadata.dependencies || [];
      for (const dep of dependencies) {
        await this.startPlugin(dep);
      }

      // Initialize plugin — hooks scoped to this plugin only
      if (descriptor.state === PluginState.Registered) {
        await this.callPluginHook(descriptor, 'before:initialize');

        if (descriptor.plugin.initialize) {
          await descriptor.plugin.initialize(descriptor.context);
        }

        descriptor.state = PluginState.Initialized;
        await this.callPluginHook(descriptor, 'after:initialize');
      }

      // Configure plugin
      if (descriptor.state === PluginState.Initialized) {
        const config = this.getPluginConfig(name);

        await this.callPluginHook(descriptor, 'before:configure', config);

        if (descriptor.plugin.configure) {
          await descriptor.plugin.configure(config);
        }

        descriptor.config = config;
        descriptor.state = PluginState.Configured;
        await this.callPluginHook(descriptor, 'after:configure', config);
      }

      // Start plugin
      await this.callPluginHook(descriptor, 'before:start');

      if (descriptor.plugin.start) {
        await descriptor.plugin.start(descriptor.context);
      }

      descriptor.state = PluginState.Started;
      descriptor.startTime = Date.now();

      await this.callPluginHook(descriptor, 'after:start');

      this.logger?.info(`Plugin '${name}' started successfully`, {
        loadTime: descriptor.loadTime,
        startTime: descriptor.startTime
      });

    } catch (error) {
      descriptor.state = PluginState.Failed;
      descriptor.error = error as Error;
      
      this.logger?.error(`Failed to start plugin '${name}'`, { error });
      throw error;
    }
  }

  private async stopPlugin(name: string): Promise<void> {
    const descriptor = this.plugins.get(name);
    if (!descriptor || descriptor.state !== PluginState.Started) {
      return;
    }

    try {
      await this.callPluginHook(descriptor, 'before:stop');

      if (descriptor.plugin.stop) {
        await descriptor.plugin.stop();
      }

      descriptor.state = PluginState.Stopped;
      await this.callPluginHook(descriptor, 'after:stop');

      this.logger?.info(`Plugin '${name}' stopped successfully`);
    } catch (error) {
      this.logger?.error(`Failed to stop plugin '${name}'`, { error });
      throw error;
    }
  }

  private async callPluginHook(descriptor: IPluginDescriptor, hook: keyof IPluginHooks, ...args: unknown[]): Promise<void> {
    const hookHandler = descriptor.plugin.hooks?.[hook];
    if (typeof hookHandler === 'function') {
      try {
        await (hookHandler as (...args: unknown[]) => unknown).call(descriptor.plugin, ...args);
      } catch (error) {
        this.logger?.error(`Hook '${hook}' failed for plugin '${descriptor.plugin.metadata.name}'`, {
          error,
          plugin: descriptor.plugin.metadata.name
        });
        throw error;
      }
    }
  }

  private createPluginContext(pluginName: string): IPluginContext {
    return {
      getService: <T>(token: string | symbol): T => {
        if (!this.serviceContainer) {
          throw new Error('Service container not available');
        }
        return this.serviceContainer.resolve<T>(token);
      },
      
      registerService: <T>(token: string | symbol, implementation: T): void => {
        if (!this.serviceContainer) {
          throw new Error('Service container not available');
        }
        this.serviceContainer.registerInstance(token, implementation);
      },
      
      emit: (event: string, data?: unknown): void => {
        this.eventEmitter?.emit(`plugin:${pluginName}:${event}`, data);
      },
      
      on: (event: string, handler: (data?: unknown) => void): void => {
        this.eventEmitter?.on(`plugin:${pluginName}:${event}`, handler);
      },
      
      off: (event: string, handler: (data?: unknown) => void): void => {
        this.eventEmitter?.off(`plugin:${pluginName}:${event}`, handler);
      },
      
      getConfig: <T>(key: string, defaultValue?: T): T => {
        const fullKey = `plugins.${pluginName}.${key}`;
        return this.configManager?.get(fullKey, defaultValue) ?? defaultValue as T;
      },
      
      setConfig: (key: string, value: unknown): void => {
        const fullKey = `plugins.${pluginName}.${key}`;
        this.configManager?.set(fullKey, value);
      },
      
      log: {
        debug: (message: string, meta?: Record<string, unknown>): void => {
          this.logger?.debug(`[${pluginName}] ${message}`, meta);
        },
        info: (message: string, meta?: Record<string, unknown>): void => {
          this.logger?.info(`[${pluginName}] ${message}`, meta);
        },
        warn: (message: string, meta?: Record<string, unknown>): void => {
          this.logger?.warn(`[${pluginName}] ${message}`, meta);
        },
        error: (message: string | Error, meta?: Record<string, unknown>): void => {
          this.logger?.error(`[${pluginName}] ${message}`, meta);
        }
      }
    };
  }

  private validateDependencies(metadata: IPluginMetadata): void {
    const { dependencies = [] } = metadata;
    
    for (const dep of dependencies) {
      if (!this.plugins.has(dep)) {
        throw new Error(`Missing required dependency: ${dep}`);
      }
    }
  }

  private buildDependencyGraph(metadata: IPluginMetadata): void {
    const { name, dependencies = [] } = metadata;
    this.dependencyGraph.set(name, new Set(dependencies));
  }

  private getDependents(pluginName: string): string[] {
    const dependents: string[] = [];
    
    for (const [name, deps] of this.dependencyGraph) {
      if (deps.has(pluginName)) {
        dependents.push(name);
      }
    }
    
    return dependents;
  }

  private topologicalSort(): string[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const result: string[] = [];

    const visit = (name: string): void => {
      if (visiting.has(name)) {
        throw new Error(`Circular dependency detected involving: ${name}`);
      }
      
      if (visited.has(name)) {
        return;
      }

      visiting.add(name);
      
      const dependencies = this.dependencyGraph.get(name) || new Set();
      for (const dep of dependencies) {
        visit(dep);
      }
      
      visiting.delete(name);
      visited.add(name);
      result.push(name);
    };

    for (const pluginName of this.plugins.keys()) {
      if (!visited.has(pluginName)) {
        visit(pluginName);
      }
    }

    return result;
  }

  private getPluginConfig(pluginName: string): Record<string, unknown> {
    const baseKey = `plugins.${pluginName}`;
    return this.configManager?.get(baseKey, {}) || {};
  }

  private isValidPlugin(plugin: unknown): plugin is IPlugin {
    return (
      typeof plugin === 'object' &&
      plugin !== null &&
      'metadata' in plugin &&
      typeof (plugin as { metadata: unknown }).metadata === 'object' &&
      typeof (plugin as { metadata: { name: unknown; version: unknown } }).metadata.name === 'string' &&
      typeof (plugin as { metadata: { name: unknown; version: unknown } }).metadata.version === 'string'
    );
  }
}

/**
 * Plugin decorator for automatic registration
 */
export function Plugin(metadata: Partial<IPluginMetadata>) {
  return function <T extends new (...args: unknown[]) => IPlugin>(constructor: T): T {
    const pluginMetadata: IPluginMetadata = {
      name: metadata.name || constructor.name,
      version: metadata.version || '1.0.0',
      ...metadata
    };

    // Create a wrapper constructor that adds metadata
    const PluginWrapper = function (this: IPlugin, ...args: unknown[]) {
      // Call original constructor
      const instance = Reflect.construct(constructor, args, PluginWrapper) as IPlugin;
      // Override metadata property
      Object.defineProperty(instance, 'metadata', {
        value: pluginMetadata,
        writable: false,
        enumerable: true,
        configurable: false
      });
      return instance;
    };

    // Set up prototype chain
    PluginWrapper.prototype = Object.create(constructor.prototype);
    PluginWrapper.prototype.constructor = PluginWrapper;
    
    // Copy static properties
    Object.setPrototypeOf(PluginWrapper, constructor);
    Object.defineProperty(PluginWrapper, 'name', { value: constructor.name });

    return PluginWrapper as unknown as T;
  };
}

/**
 * Helper functions for plugin development
 */
export class PluginHelpers {
  static createSimplePlugin(
    metadata: IPluginMetadata,
    handlers: Partial<Pick<IPlugin, 'initialize' | 'configure' | 'start' | 'stop' | 'destroy'>>
  ): IPlugin {
    return {
      metadata,
      ...handlers
    };
  }

  static createHookPlugin(
    metadata: IPluginMetadata,
    hooks: IPluginHooks
  ): IPlugin {
    return {
      metadata,
      hooks
    };
  }
}