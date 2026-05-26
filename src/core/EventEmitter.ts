import { IEvent, EventListener } from '../types/index.js';

/**
 * Generic EventEmitter for SDK-wide event handling
 * Consumer-driven types with graceful handling
 */
export class EventEmitter {
  private listeners: Map<string, Set<EventListener<unknown>>> = new Map();
  private onceListeners: Map<string, Set<EventListener<unknown>>> = new Map();
  private debug: boolean;

  constructor(debug = false) {
    this.debug = debug;
  }

  /**
   * Subscribe to an event with consumer-defined data type
   */
  on<TData = unknown>(eventType: string, listener: EventListener<TData>): () => void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    
    // Type-safe casting - consumer takes responsibility for type compatibility
    this.listeners.get(eventType)!.add(listener as EventListener<unknown>);
    
    if (this.debug) {
      console.log(`[EventEmitter] Registered listener for: ${eventType}`);
    }

    // Return unsubscribe function
    return () => this.off(eventType, listener);
  }

  /**
   * Subscribe to an event once with consumer-defined data type
   */
  once<TData = unknown>(eventType: string, listener: EventListener<TData>): () => void {
    if (!this.onceListeners.has(eventType)) {
      this.onceListeners.set(eventType, new Set());
    }
    
    // Type-safe casting - consumer takes responsibility for type compatibility
    this.onceListeners.get(eventType)!.add(listener as EventListener<unknown>);
    
    if (this.debug) {
      console.log(`[EventEmitter] Registered one-time listener for: ${eventType}`);
    }

    // Return unsubscribe function
    return () => {
      const listeners = this.onceListeners.get(eventType);
      if (listeners) {
        listeners.delete(listener as EventListener<unknown>);
      }
    };
  }

  /**
   * Unsubscribe from an event
   */
  off<TData = unknown>(eventType: string, listener: EventListener<TData>): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      listeners.delete(listener as EventListener<unknown>);
      if (listeners.size === 0) {
        this.listeners.delete(eventType);
      }
    }

    const onceListeners = this.onceListeners.get(eventType);
    if (onceListeners) {
      onceListeners.delete(listener as EventListener<unknown>);
      if (onceListeners.size === 0) {
        this.onceListeners.delete(eventType);
      }
    }

    if (this.debug) {
      console.log(`[EventEmitter] Removed listener for: ${eventType}`);
    }
  }

  /**
   * Emit an event with consumer-defined data type
   * Engine handles data gracefully regardless of type
   */
  async emit<TData = unknown>(eventType: string, data?: TData, source?: string): Promise<void> {
    const event: IEvent<TData> = {
      type: eventType,
      timestamp: new Date(),
      data,
      source
    };

    if (this.debug) {
      console.log(`[EventEmitter] Emitting: ${eventType}`, event);
    }

    // Regular listeners
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      const promises: Promise<void>[] = [];
      for (const listener of listeners) {
        try {
          const result = listener(event);
          if (result instanceof Promise) {
            promises.push(result);
          }
        } catch (error) {
          console.error(`[EventEmitter] Error in listener for ${eventType}:`, error);
        }
      }
      await Promise.all(promises);
    }

    // One-time listeners
    const onceListeners = this.onceListeners.get(eventType);
    if (onceListeners) {
      const promises: Promise<void>[] = [];
      const listenersToRemove = new Set(onceListeners);
      
      for (const listener of listenersToRemove) {
        try {
          const result = listener(event);
          if (result instanceof Promise) {
            promises.push(result);
          }
        } catch (error) {
          console.error(`[EventEmitter] Error in one-time listener for ${eventType}:`, error);
        }
      }
      
      // Remove all one-time listeners after execution
      this.onceListeners.delete(eventType);
      
      await Promise.all(promises);
    }
  }

  /**
   * Remove all listeners for a specific event type
   */
  removeAllListeners(eventType?: string): void {
    if (eventType) {
      this.listeners.delete(eventType);
      this.onceListeners.delete(eventType);
      if (this.debug) {
        console.log(`[EventEmitter] Removed all listeners for: ${eventType}`);
      }
    } else {
      this.listeners.clear();
      this.onceListeners.clear();
      if (this.debug) {
        console.log('[EventEmitter] Removed all listeners');
      }
    }
  }

  /**
   * Get the number of listeners for an event
   */
  listenerCount(eventType: string): number {
    const regularCount = this.listeners.get(eventType)?.size ?? 0;
    const onceCount = this.onceListeners.get(eventType)?.size ?? 0;
    return regularCount + onceCount;
  }

  /**
   * Get all event types that have listeners
   */
  eventNames(): string[] {
    const regularEvents = Array.from(this.listeners.keys());
    const onceEvents = Array.from(this.onceListeners.keys());
    return [...new Set([...regularEvents, ...onceEvents])];
  }
}