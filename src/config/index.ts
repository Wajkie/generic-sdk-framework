/**
 * Configuration management system
 * Supports environment variables, JSON files, and runtime configuration
 */

export interface IConfigProvider {
  name: string;
  load(): Promise<Record<string, unknown>>;
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
}

export interface IConfigManager {
  addProvider(provider: IConfigProvider): void;
  get<T = unknown>(key: string, defaultValue?: T): T;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
  getAll(): Record<string, unknown>;
  reload(): Promise<void>;
}

/**
 * Environment variable configuration provider
 */
export class EnvironmentConfigProvider implements IConfigProvider {
  name = 'Environment';
  private config: Record<string, unknown> = {};

  async load(): Promise<Record<string, unknown>> {
    // In browser environment, use import.meta.env, in Node use process.env
    const env = typeof process !== 'undefined' 
      ? process.env 
      : (import.meta as { env?: Record<string, unknown> })?.env || {};
    
    this.config = { ...env };
    return this.config;
  }

  get(key: string): unknown {
    return this.config[key];
  }

  set(key: string, value: unknown): void {
    this.config[key] = value;
  }

  has(key: string): boolean {
    return key in this.config;
  }
}

/**
 * JSON file configuration provider
 */
export class JsonConfigProvider implements IConfigProvider {
  name = 'JSON';
  private config: Record<string, unknown> = {};

  constructor(private configData: Record<string, unknown>) {}

  async load(): Promise<Record<string, unknown>> {
    this.config = { ...this.configData };
    return this.config;
  }

  get(key: string): unknown {
    return this.getNestedValue(this.config, key);
  }

  set(key: string, value: unknown): void {
    this.setNestedValue(this.config, key, value);
  }

  has(key: string): boolean {
    return this.getNestedValue(this.config, key) !== undefined;
  }

  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    return path.split('.').reduce((current: unknown, key: string) => {
      return current && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined;
    }, obj as unknown);
  }

  private setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
    const keys = path.split('.');
    const lastKey = keys.pop()!;
    const target = keys.reduce((current, key) => {
      if (!(key in current) || typeof current[key] !== 'object') {
        current[key] = {};
      }
      return current[key] as Record<string, unknown>;
    }, obj);
    
    target[lastKey] = value;
  }
}

/**
 * Runtime configuration provider
 */
export class RuntimeConfigProvider implements IConfigProvider {
  name = 'Runtime';
  private config: Record<string, unknown> = {};

  async load(): Promise<Record<string, unknown>> {
    return this.config;
  }

  get(key: string): unknown {
    return this.config[key];
  }

  set(key: string, value: unknown): void {
    this.config[key] = value;
  }

  has(key: string): boolean {
    return key in this.config;
  }

  clear(): void {
    this.config = {};
  }
}

/**
 * Main configuration manager
 */
export class ConfigManager implements IConfigManager {
  private providers: IConfigProvider[] = [];
  private mergedConfig: Record<string, unknown> = {};
  private initialized = false;

  addProvider(provider: IConfigProvider): void {
    this.providers.push(provider);
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    
    for (const provider of this.providers) {
      const config = await provider.load();
      this.mergedConfig = { ...this.mergedConfig, ...config };
    }
    
    this.initialized = true;
  }

  get<T = unknown>(key: string, defaultValue?: T): T {
    // Check providers in reverse order (last added has highest priority)
    for (let i = this.providers.length - 1; i >= 0; i--) {
      const provider = this.providers[i];
      if (provider.has(key)) {
        const value = provider.get(key);
        return this.parseValue(value) as T;
      }
    }
    
    // Fallback to merged config
    const value = this.getNestedValue(this.mergedConfig, key);
    return value !== undefined ? (this.parseValue(value) as T) : (defaultValue as T);
  }

  set(key: string, value: unknown): void {
    // Set in runtime provider (highest priority)
    const runtimeProvider = this.providers.find(p => p.name === 'Runtime');
    if (runtimeProvider) {
      runtimeProvider.set(key, value);
    } else {
      // If no runtime provider, set in merged config
      this.setNestedValue(this.mergedConfig, key, value);
    }
  }

  has(key: string): boolean {
    return this.providers.some(provider => provider.has(key)) ||
           this.getNestedValue(this.mergedConfig, key) !== undefined;
  }

  getAll(): Record<string, unknown> {
    return { ...this.mergedConfig };
  }

  async reload(): Promise<void> {
    this.mergedConfig = {};
    this.initialized = false;
    await this.initialize();
  }

  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    return path.split('.').reduce((current: unknown, key: string) => {
      return current && typeof current === 'object' ? (current as Record<string, unknown>)[key] : undefined;
    }, obj as unknown);
  }

  private setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
    const keys = path.split('.');
    const lastKey = keys.pop()!;
    const target = keys.reduce((current, key) => {
      if (!(key in current) || typeof current[key] !== 'object') {
        current[key] = {};
      }
      return current[key] as Record<string, unknown>;
    }, obj);
    
    target[lastKey] = value;
  }

  private parseValue(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    
    // Try to parse common value types
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value === 'null') return null;
    if (value === 'undefined') return undefined;
    
    // Try to parse numbers
    if (/^-?\d+$/.test(value)) return parseInt(value, 10);
    if (/^-?\d+\.\d+$/.test(value)) return parseFloat(value);
    
    // Try to parse JSON
    if ((value.startsWith('{') && value.endsWith('}')) || 
        (value.startsWith('[') && value.endsWith(']'))) {
      try {
        return JSON.parse(value);
      } catch {
        // Return as string if JSON parsing fails
      }
    }
    
    return value;
  }
}

/**
 * Configuration schema validation
 */
export interface IConfigSchema {
  [key: string]: {
    type: 'string' | 'number' | 'boolean' | 'object' | 'array';
    required?: boolean;
    default?: unknown;
    validate?: (value: unknown) => boolean;
    description?: string;
  };
}

export class ConfigValidator {
  static validate(config: Record<string, unknown>, schema: IConfigSchema): ValidationResult {
    const errors: string[] = [];
    
    for (const [key, definition] of Object.entries(schema)) {
      const value = config[key];
      
      if (definition.required && (value === undefined || value === null)) {
        errors.push(`Required configuration key '${key}' is missing`);
        continue;
      }
      
      if (value !== undefined && value !== null) {
        if (!this.validateType(value, definition.type)) {
          errors.push(`Configuration key '${key}' must be of type ${definition.type}`);
        }
        
        if (definition.validate && !definition.validate(value)) {
          errors.push(`Configuration key '${key}' failed custom validation`);
        }
      }
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }
  
  static applyDefaults(config: Record<string, unknown>, schema: IConfigSchema): Record<string, unknown> {
    const result = { ...config };
    
    for (const [key, definition] of Object.entries(schema)) {
      if (result[key] === undefined && definition.default !== undefined) {
        result[key] = definition.default;
      }
    }
    
    return result;
  }
  
  private static validateType(value: unknown, expectedType: string): boolean {
    switch (expectedType) {
      case 'string': return typeof value === 'string';
      case 'number': return typeof value === 'number' && !isNaN(value);
      case 'boolean': return typeof value === 'boolean';
      case 'object': return typeof value === 'object' && value !== null && !Array.isArray(value);
      case 'array': return Array.isArray(value);
      default: return true;
    }
  }
}

interface ValidationResult {
  isValid: boolean;
  errors: string[];
}