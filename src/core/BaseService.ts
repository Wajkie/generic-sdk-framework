import { IService } from '../types/index.js';
import { EventEmitter } from './EventEmitter.js';

/**
 * Base Service class that all domain services should extend
 * Provides common functionality like event handling and lifecycle management
 */
export abstract class BaseService implements IService {
  public events: EventEmitter;  // Changed to public for BaseEngine access
  protected isInitialized = false;

  constructor(
    public readonly name: string,
    events?: EventEmitter
  ) {
    this.events = events || new EventEmitter();
  }

  /**
   * Initialize the service - override in subclasses for specific setup
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    await this.onInitialize();
    this.isInitialized = true;
    
    await this.events.emit('service:initialized', { serviceName: this.name });
  }

  /**
   * Cleanup the service - override in subclasses for specific cleanup
   */
  async cleanup(): Promise<void> {
    if (!this.isInitialized) {
      return;
    }

    await this.onCleanup();
    this.isInitialized = false;
    
    await this.events.emit('service:cleaned', { serviceName: this.name });
  }

  /**
   * Check if service is ready for operations
   */
  isReady(): boolean {
    return this.isInitialized;
  }

  /**
   * Get the event emitter for this service
   */
  getEventEmitter(): EventEmitter {
    return this.events;
  }

  /**
   * Override this method for service-specific initialization
   */
  protected async onInitialize(): Promise<void> {
    // Default implementation does nothing
  }

  /**
   * Override this method for service-specific cleanup
   */
  protected async onCleanup(): Promise<void> {
    // Default implementation does nothing
  }

  /**
   * Emit an event from this service with consumer-defined data type
   */
  protected async emitEvent<TData = unknown>(eventType: string, data?: TData): Promise<void> {
    await this.events.emit<TData>(eventType, data, this.name);
  }

  /**
   * Validate that the service is ready before executing operations
   */
  protected validateReady(): void {
    if (!this.isInitialized) {
      throw new Error(`Service ${this.name} is not initialized`);
    }
  }
}