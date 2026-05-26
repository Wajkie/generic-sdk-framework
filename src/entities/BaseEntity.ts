import { IEntity } from '../types/index.js';

/**
 * Base Entity class that all domain entities should extend
 * Provides common functionality like ID generation and timestamps
 */
export abstract class BaseEntity implements IEntity {
  public readonly id: string;
  public readonly createdAt: Date;
  public updatedAt: Date;

  constructor(id?: string) {
    this.id = id || this.generateId();
    this.createdAt = new Date();
    this.updatedAt = new Date();
  }

  /**
   * Update the entity's timestamp - call this when modifying entity state
   */
  protected touch(): void {
    this.updatedAt = new Date();
  }

  /**
   * Generate a unique ID for this entity
   * Override this method if you need a specific ID format
   */
  protected generateId(): string {
    return `${this.constructor.name.toLowerCase()}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Clone this entity with optional updates
   */
  abstract clone(updates?: Partial<this>): this;

  /**
   * Validate entity state - override in subclasses
   */
  validate(): boolean {
    return this.id !== undefined && this.createdAt !== undefined && this.updatedAt !== undefined;
  }

  /**
   * Get a plain object representation of this entity
   */
  toJSON(): Record<string, unknown> {
    return {
      id: this.id,
      createdAt: this.createdAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
      ...this.getSerializableFields()
    };
  }

  /**
   * Get fields that should be included in serialization
   * Override this in subclasses to control what gets serialized
   */
  protected getSerializableFields(): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    
    // Get all enumerable properties except the base ones
    for (const key in this) {
      if (key !== 'id' && key !== 'createdAt' && key !== 'updatedAt') {
        const value = this[key];
        if (typeof value !== 'function') {
          result[key] = value;
        }
      }
    }
    
    return result;
  }

  /**
   * Create entity from plain object
   */
  static fromJSON<T extends BaseEntity>(this: new (...args: unknown[]) => T, data: Record<string, unknown>): T {
    // This is a generic implementation - subclasses should override for specific behavior
    const entity = Object.create(this.prototype);
    entity.id = data.id;
    entity.createdAt = new Date(data.createdAt as string);
    entity.updatedAt = new Date(data.updatedAt as string);
    
    // Copy other properties
    for (const key in data) {
      if (key !== 'id' && key !== 'createdAt' && key !== 'updatedAt') {
        entity[key] = data[key];
      }
    }
    
    return entity;
  }
}