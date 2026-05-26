import { BaseService } from '../core/BaseService.js';

/**
 * Generic CRUD Service that consumers can extend with their own data types
 * Consumer decides the entity shape, engine handles it gracefully
 */
export abstract class CRUDService<
  TEntity extends { id: string },
  TCreateData = Partial<TEntity>,
  TUpdateData = Partial<Omit<TEntity, 'id'>>,
  TQuery = Record<string, unknown>
> extends BaseService {
  
  protected entities: Map<string, TEntity> = new Map();

  constructor(serviceName: string) {
    super(serviceName);
  }

  /**
   * Create entity - consumer defines the data shape
   */
  async create<TResult extends TEntity = TEntity>(
    data: TCreateData,
    options?: { validate?: boolean }
  ): Promise<TResult> {
    this.validateReady();
    
    const entity = await this.buildEntity(data);
    
    if (options?.validate !== false) {
      await this.validateEntity(entity);
    }
    
    this.entities.set(entity.id, entity);
    
    await this.emitEvent<{ entity: TEntity; data: TCreateData }>('entity:created', {
      entity,
      data
    });
    
    return entity as TResult;
  }

  /**
   * Find entity by ID - graceful handling if not found
   */
  async findById<TResult extends TEntity = TEntity>(
    id: string,
    options?: { throwIfNotFound?: boolean }
  ): Promise<TResult | null> {
    this.validateReady();
    
    const entity = this.entities.get(id);
    
    if (!entity && options?.throwIfNotFound) {
      throw new Error(`Entity with ID ${id} not found`);
    }
    
    return (entity as TResult) || null;
  }

  /**
   * Find entities by query - consumer defines query shape
   */
  async findMany<TResult extends TEntity = TEntity>(
    query?: TQuery,
    options?: {
      limit?: number;
      offset?: number;
      orderBy?: keyof TEntity;
      orderDirection?: 'asc' | 'desc';
    }
  ): Promise<TResult[]> {
    this.validateReady();
    
    let results = Array.from(this.entities.values());
    
    // Apply consumer-defined filtering
    if (query) {
      results = await this.applyQuery(results, query);
    }
    
    // Apply ordering
    if (options?.orderBy) {
      results = this.applyOrdering(results, options.orderBy, options.orderDirection);
    }
    
    // Apply pagination
    if (options?.offset) {
      results = results.slice(options.offset);
    }
    if (options?.limit) {
      results = results.slice(0, options.limit);
    }
    
    return results as TResult[];
  }

  /**
   * Update entity - consumer defines update data shape
   */
  async update<TResult extends TEntity = TEntity>(
    id: string,
    updates: TUpdateData,
    options?: { validate?: boolean; upsert?: boolean }
  ): Promise<TResult> {
    this.validateReady();
    
    const entity = this.entities.get(id);
    
    if (!entity && options?.upsert) {
      // Consumer can enable upsert behavior
      return await this.create(updates as unknown as TCreateData, options);
    }
    
    if (!entity) {
      throw new Error(`Entity with ID ${id} not found`);
    }
    
    const updatedEntity = await this.applyUpdates(entity, updates);
    
    if (options?.validate !== false) {
      await this.validateEntity(updatedEntity);
    }
    
    this.entities.set(id, updatedEntity);
    
    await this.emitEvent<{ 
      entity: TEntity; 
      updates: TUpdateData; 
      previousEntity: TEntity 
    }>('entity:updated', {
      entity: updatedEntity,
      updates,
      previousEntity: entity
    });
    
    return updatedEntity as TResult;
  }

  /**
   * Delete entity - graceful handling
   */
  async delete(
    id: string,
    options?: { soft?: boolean; cascade?: boolean }
  ): Promise<boolean> {
    this.validateReady();
    
    const entity = this.entities.get(id);
    
    if (!entity) {
      return false; // Gracefully handle non-existent entities
    }
    
    if (options?.soft) {
      // Consumer can implement soft delete
      await this.applySoftDelete(entity);
    } else {
      this.entities.delete(id);
    }
    
    if (options?.cascade) {
      await this.handleCascadeDelete(entity);
    }

    await this.emitEvent<{ entity: TEntity; options?: typeof options }>('entity:deleted', {
      entity,
      options
    });

    return true;
  }

  /**
   * Abstract methods that consumers must implement
   */
  protected abstract buildEntity(data: TCreateData): Promise<TEntity> | TEntity;
  
  /**
   * Optional methods consumers can override for custom behavior
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async validateEntity(_entity: TEntity): Promise<void> {
    // Default: no validation - consumer can override
  }
  
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async applyQuery(entities: TEntity[], _query: TQuery): Promise<TEntity[]> {
    // Default: return all - consumer can override for filtering logic
    return entities;
  }
  
  protected applyOrdering(
    entities: TEntity[],
    orderBy: keyof TEntity,
    direction: 'asc' | 'desc' = 'asc'
  ): TEntity[] {
    return [...entities].sort((a, b) => {
      const aVal = a[orderBy];
      const bVal = b[orderBy];
      
      if (aVal < bVal) return direction === 'asc' ? -1 : 1;
      if (aVal > bVal) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  }
  
  protected async applyUpdates(entity: TEntity, updates: TUpdateData): Promise<TEntity> {
    // Default: shallow merge - consumer can override for complex update logic
    return { ...entity, ...updates } as TEntity;
  }
  
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async applySoftDelete(_entity: TEntity): Promise<void> {
    // Default: no-op - consumer implements if needed
  }
  
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async handleCascadeDelete(_entity: TEntity): Promise<void> {
    // Default: no-op - consumer implements if needed
  }
}