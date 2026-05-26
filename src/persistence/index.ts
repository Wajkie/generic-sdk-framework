/**
 * Repository interfaces for data persistence
 * Consumer defines storage implementation, framework provides abstractions
 */

export interface IRepository<TEntity extends { id: string }> {
  create(entity: TEntity): Promise<TEntity>;
  save(entity: TEntity): Promise<void>;
  findById(id: string): Promise<TEntity | null>;
  findMany(query?: Record<string, unknown>): Promise<TEntity[]>;
  update(id: string, updates: Partial<TEntity>): Promise<TEntity>;
  delete(id: string): Promise<boolean>;
  exists(id: string): Promise<boolean>;
  count(query?: Record<string, unknown>): Promise<number>;
}

/**
 * Query builder for complex repository queries
 */
export interface IQueryBuilder<TEntity> {
  where(field: keyof TEntity, operator: QueryOperator, value: unknown): IQueryBuilder<TEntity>;
  whereIn(field: keyof TEntity, values: unknown[]): IQueryBuilder<TEntity>;
  whereBetween(field: keyof TEntity, min: unknown, max: unknown): IQueryBuilder<TEntity>;
  orderBy(field: keyof TEntity, direction?: 'asc' | 'desc'): IQueryBuilder<TEntity>;
  limit(count: number): IQueryBuilder<TEntity>;
  offset(count: number): IQueryBuilder<TEntity>;
  execute(): Promise<TEntity[]>;
  first(): Promise<TEntity | null>;
  count(): Promise<number>;
}

export type QueryOperator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'contains';

/**
 * Transaction interface for atomic operations
 */
export interface ITransaction {
  commit(): Promise<void>;
  rollback(): Promise<void>;
  isActive(): boolean;
}

/**
 * Unit of Work pattern for managing entity changes
 */
export interface IUnitOfWork {
  registerNew<T extends { id: string }>(entity: T, repository: IRepository<T>): void;
  registerDirty<T extends { id: string }>(entity: T, repository: IRepository<T>): void;
  registerDeleted<T extends { id: string }>(entity: T, repository: IRepository<T>): void;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

/**
 * Connection interface for different storage types
 */
export interface IConnection {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  beginTransaction(): Promise<ITransaction>;
}

/**
 * Storage provider interface - consumer implements for their storage type
 */
export interface IStorageProvider {
  name: string;
  createConnection(config: Record<string, unknown>): IConnection;
  createRepository<T extends { id: string }>(
    entityName: string,
    connection: IConnection
  ): IRepository<T>;
}

/**
 * In-memory repository implementation (default fallback)
 */
export class InMemoryRepository<TEntity extends { id: string }> implements IRepository<TEntity> {
  private entities: Map<string, TEntity> = new Map();

  async create(entity: TEntity): Promise<TEntity> {
    this.entities.set(entity.id, { ...entity });
    return { ...entity };
  }

  async save(entity: TEntity): Promise<void> {
    this.entities.set(entity.id, { ...entity });
  }

  async findById(id: string): Promise<TEntity | null> {
    const entity = this.entities.get(id);
    return entity ? { ...entity } : null;
  }

  async findMany(query?: Record<string, unknown>): Promise<TEntity[]> {
    let entities = Array.from(this.entities.values());
    
    if (query) {
      entities = entities.filter(entity => {
        return Object.entries(query).every(([key, value]) => {
          return (entity as Record<string, unknown>)[key] === value;
        });
      });
    }
    
    return entities.map(entity => ({ ...entity }));
  }

  async update(id: string, updates: Partial<TEntity>): Promise<TEntity> {
    const entity = this.entities.get(id);
    if (!entity) {
      throw new Error(`Entity with ID ${id} not found`);
    }
    
    const updated = { ...entity, ...updates };
    this.entities.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<boolean> {
    return this.entities.delete(id);
  }

  async exists(id: string): Promise<boolean> {
    return this.entities.has(id);
  }

  async count(query?: Record<string, unknown>): Promise<number> {
    const entities = await this.findMany(query);
    return entities.length;
  }
}

/**
 * In-memory storage provider
 */
export class InMemoryStorageProvider implements IStorageProvider {
  name = 'InMemory';
  private connections: Map<string, InMemoryConnection> = new Map();

  createConnection(config: Record<string, unknown>): IConnection {
    const connectionId = config.connectionId as string || 'default';
    
    if (!this.connections.has(connectionId)) {
      this.connections.set(connectionId, new InMemoryConnection());
    }
    
    return this.connections.get(connectionId)!;
  }

  createRepository<T extends { id: string }>(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _entityName: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars  
    _connection: IConnection
  ): IRepository<T> {
    return new InMemoryRepository<T>();
  }
}

class InMemoryConnection implements IConnection {
  private connected = false;

  async connect(): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async beginTransaction(): Promise<ITransaction> {
    return new InMemoryTransaction();
  }
}

class InMemoryTransaction implements ITransaction {
  private active = true;

  async commit(): Promise<void> {
    this.active = false;
  }

  async rollback(): Promise<void> {
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }
}