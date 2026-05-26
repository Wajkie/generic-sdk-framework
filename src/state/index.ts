/**
 * State Management System
 * Provides centralized state with subscriptions, middleware, and time travel
 */

export type StateSelector<TState, TResult> = (state: TState) => TResult;
export type StateSubscriber<TState> = (state: TState, previousState: TState) => void;
export type StateMiddleware<TState> = (
  action: IStateAction,
  state: TState,
  next: (action: IStateAction) => void
) => void;

export interface IStateAction {
  type: string;
  payload?: unknown;
  meta?: Record<string, unknown>;
  timestamp?: number;
}

export interface IStateChange<TState> {
  action: IStateAction;
  previousState: TState;
  newState: TState;
  timestamp: number;
}

export interface IStateStore<TState> {
  getState(): TState;
  dispatch(action: IStateAction): void;
  subscribe(subscriber: StateSubscriber<TState>): () => void;
  select<TResult>(selector: StateSelector<TState, TResult>): TResult;
  addMiddleware(middleware: StateMiddleware<TState>): void;
  removeMiddleware(middleware: StateMiddleware<TState>): void;
  replaceState(newState: TState): void;
  reset(): void;
  dispose(): void;
}

export interface IStateHistory<TState> {
  getHistory(): IStateChange<TState>[];
  canUndo(): boolean;
  canRedo(): boolean;
  undo(): void;
  redo(): void;
  jumpTo(index: number): void;
  clear(): void;
  setMaxHistory(max: number): void;
}

export interface IStateManager<TState> extends IStateStore<TState>, IStateHistory<TState> {
  createSlice<TSlice>(
    path: string,
    initialState: TSlice,
    reducers: Record<string, (state: TSlice, action: IStateAction) => TSlice>
  ): IStateSlice<TSlice>;
}

export interface IStateSlice<TSlice> {
  getState(): TSlice;
  dispatch(action: IStateAction): void;
  subscribe(subscriber: StateSubscriber<TSlice>): () => void;
  select<TResult>(selector: StateSelector<TSlice, TResult>): TResult;
  actions: Record<string, (...args: unknown[]) => IStateAction>;
}

/**
 * State reducer function type
 */
export type StateReducer<TState> = (state: TState, action: IStateAction) => TState;

/**
 * Main state manager implementation
 */
export class StateManager<TState> implements IStateManager<TState> {
  private currentState: TState;
  private readonly initialState: TState;
  private readonly subscribers: Set<StateSubscriber<TState>> = new Set();
  private readonly middleware: StateMiddleware<TState>[] = [];
  private readonly history: IStateChange<TState>[] = [];
  private historyIndex = -1;
  private maxHistory = 100;
  private isDispatching = false;
  private isDisposed = false;

  constructor(
    initialState: TState,
    private reducer: StateReducer<TState>
  ) {
    this.initialState = this.deepClone(initialState);
    this.currentState = this.deepClone(initialState);
  }

  getState(): TState {
    return this.currentState;
  }

  dispatch(action: IStateAction): void {
    if (this.isDisposed) {
      throw new Error('StateManager has been disposed');
    }

    if (this.isDispatching) {
      throw new Error('Cannot dispatch action while already dispatching');
    }

    const actionWithMeta: IStateAction = {
      ...action,
      timestamp: action.timestamp || Date.now()
    };

    this.isDispatching = true;

    try {
      this.executeMiddleware(actionWithMeta, (processedAction) => {
        this.processAction(processedAction);
      });
    } finally {
      this.isDispatching = false;
    }
  }

  subscribe(subscriber: StateSubscriber<TState>): () => void {
    if (this.isDisposed) {
      throw new Error('StateManager has been disposed');
    }

    this.subscribers.add(subscriber);

    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  select<TResult>(selector: StateSelector<TState, TResult>): TResult {
    return selector(this.currentState);
  }

  addMiddleware(middleware: StateMiddleware<TState>): void {
    this.middleware.push(middleware);
  }

  removeMiddleware(middleware: StateMiddleware<TState>): void {
    const index = this.middleware.indexOf(middleware);
    if (index >= 0) {
      this.middleware.splice(index, 1);
    }
  }

  replaceState(newState: TState): void {
    if (this.isDisposed) {
      throw new Error('StateManager has been disposed');
    }

    const previousState = this.currentState;
    this.currentState = this.deepClone(newState);
    this.notifySubscribers(previousState);
  }

  reset(): void {
    this.replaceState(this.initialState);
    this.history.length = 0;
    this.historyIndex = -1;
  }

  dispose(): void {
    if (this.isDisposed) return;

    this.isDisposed = true;
    this.subscribers.clear();
    this.middleware.length = 0;
    this.history.length = 0;
  }

  // History management
  getHistory(): IStateChange<TState>[] {
    return [...this.history];
  }

  canUndo(): boolean {
    return this.historyIndex > 0;
  }

  canRedo(): boolean {
    return this.historyIndex < this.history.length - 1;
  }

  undo(): void {
    if (!this.canUndo()) {
      throw new Error('Cannot undo: no previous state available');
    }

    this.historyIndex--;
    const change = this.history[this.historyIndex];
    const previousState = this.currentState;
    this.currentState = this.deepClone(change.previousState);
    this.notifySubscribers(previousState);
  }

  redo(): void {
    if (!this.canRedo()) {
      throw new Error('Cannot redo: no next state available');
    }

    this.historyIndex++;
    const change = this.history[this.historyIndex];
    const previousState = this.currentState;
    this.currentState = this.deepClone(change.newState);
    this.notifySubscribers(previousState);
  }

  jumpTo(index: number): void {
    if (index < 0 || index >= this.history.length) {
      throw new Error(`Invalid history index: ${index}`);
    }

    this.historyIndex = index;
    const change = this.history[index];
    const previousState = this.currentState;
    this.currentState = this.deepClone(change.newState);
    this.notifySubscribers(previousState);
  }

  clear(): void {
    this.history.length = 0;
    this.historyIndex = -1;
  }

  setMaxHistory(max: number): void {
    this.maxHistory = Math.max(0, max);
    this.trimHistory();
  }

  createSlice<TSlice>(
    path: string,
    initialState: TSlice,
    reducers: Record<string, (state: TSlice, action: IStateAction) => TSlice>
  ): IStateSlice<TSlice> {
    return new StateSlice(this, path, initialState, reducers);
  }

  private executeMiddleware(action: IStateAction, final: (action: IStateAction) => void): void {
    let index = 0;

    const next = (processedAction: IStateAction): void => {
      if (index >= this.middleware.length) {
        final(processedAction);
        return;
      }

      const middleware = this.middleware[index++];
      middleware(processedAction, this.currentState, next);
    };

    next(action);
  }

  private processAction(action: IStateAction): void {
    const previousState = this.currentState;
    const newState = this.reducer(this.currentState, action);

    if (newState !== this.currentState) {
      this.currentState = this.deepClone(newState);
      this.addToHistory(action, previousState, this.currentState);
      this.notifySubscribers(previousState);
    }
  }

  private addToHistory(action: IStateAction, previousState: TState, newState: TState): void {
    // Remove any future history if we're not at the end
    if (this.historyIndex < this.history.length - 1) {
      this.history.splice(this.historyIndex + 1);
    }

    const change: IStateChange<TState> = {
      action,
      previousState: this.deepClone(previousState),
      newState: this.deepClone(newState),
      timestamp: action.timestamp || Date.now()
    };

    this.history.push(change);
    this.historyIndex = this.history.length - 1;
    this.trimHistory();
  }

  private trimHistory(): void {
    if (this.history.length > this.maxHistory) {
      const excess = this.history.length - this.maxHistory;
      this.history.splice(0, excess);
      this.historyIndex = Math.max(0, this.historyIndex - excess);
    }
  }

  private notifySubscribers(previousState: TState): void {
    this.subscribers.forEach(subscriber => {
      try {
        subscriber(this.currentState, previousState);
      } catch (error) {
        console.error('Error in state subscriber:', error);
      }
    });
  }

  private deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }

    if (obj instanceof Date) {
      return new Date(obj.getTime()) as unknown as T;
    }

    if (obj instanceof Array) {
      return obj.map(item => this.deepClone(item)) as unknown as T;
    }

    if (typeof obj === 'object') {
      const cloned = {} as T;
      for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          cloned[key] = this.deepClone(obj[key]);
        }
      }
      return cloned;
    }

    return obj;
  }
}

/**
 * State slice implementation for managing parts of the state
 */
class StateSlice<TSlice> implements IStateSlice<TSlice> {
  public readonly actions: Record<string, (...args: unknown[]) => IStateAction>;
  private readonly pathSegments: string[];

  constructor(
    private stateManager: IStateStore<unknown>,
    private path: string,
    private initialState: TSlice,
    private reducers: Record<string, (state: TSlice, action: IStateAction) => TSlice>
  ) {
    this.pathSegments = path.split('.');
    this.actions = this.createActionCreators();
  }

  getState(): TSlice {
    const fullState = this.stateManager.getState();
    return this.getNestedValue(fullState, this.pathSegments) ?? this.initialState;
  }

  dispatch(action: IStateAction): void {
    this.stateManager.dispatch(action);
  }

  subscribe(subscriber: StateSubscriber<TSlice>): () => void {
    let previousSliceState = this.getState();

    return this.stateManager.subscribe(() => {
      const currentSliceState = this.getState();
      if (currentSliceState !== previousSliceState) {
        subscriber(currentSliceState, previousSliceState);
        previousSliceState = currentSliceState;
      }
    });
  }

  select<TResult>(selector: StateSelector<TSlice, TResult>): TResult {
    return selector(this.getState());
  }

  private createActionCreators(): Record<string, (...args: unknown[]) => IStateAction> {
    const actions: Record<string, (...args: unknown[]) => IStateAction> = {};

    for (const actionType of Object.keys(this.reducers)) {
      actions[actionType] = (...args: unknown[]): IStateAction => ({
        type: `${this.path}/${actionType}`,
        payload: args.length === 1 ? args[0] : args
      });
    }

    return actions;
  }

  private getNestedValue(obj: unknown, path: string[]): TSlice | undefined {
    let current = obj;
    
    for (const segment of path) {
      if (current === null || current === undefined || typeof current !== 'object') {
        return undefined;
      }
      current = (current as Record<string, unknown>)[segment];
    }
    
    return current as TSlice;
  }
}

/**
 * Built-in middleware implementations
 */
export class StateMiddlewares {
  /**
   * Logging middleware for debugging
   */
  static logger<TState>(
    logger?: { info(message: string, meta?: Record<string, unknown>): void }
  ): StateMiddleware<TState> {
    return (action, state, next) => {
      const start = Date.now();
      
      logger?.info('State action dispatched', {
        action: action.type,
        payload: action.payload,
        timestamp: action.timestamp
      });
      
      next(action);
      
      const duration = Date.now() - start;
      logger?.info('State action processed', {
        action: action.type,
        duration: `${duration}ms`
      });
    };
  }

  /**
   * Validation middleware
   */
  static validator<TState>(
    validate: (action: IStateAction, state: TState) => boolean | string
  ): StateMiddleware<TState> {
    return (action, state, next) => {
      const result = validate(action, state);
      
      if (result === false) {
        throw new Error(`Invalid action: ${action.type}`);
      }
      
      if (typeof result === 'string') {
        throw new Error(`Action validation failed: ${result}`);
      }
      
      next(action);
    };
  }

  /**
   * Thunk middleware for async actions
   */
  static thunk<TState>(): StateMiddleware<TState> {
    return (action, state, next) => {
      if (typeof action.payload === 'function') {
        const thunk = action.payload as (dispatch: (action: IStateAction) => void, getState: () => TState) => void;
        thunk(next, () => state);
      } else {
        next(action);
      }
    };
  }

  /**
   * Persistence middleware
   */
  static persistence<TState>(
    key: string,
    storage: { setItem(key: string, value: string): void; getItem(key: string): string | null }
  ): StateMiddleware<TState> {
    return (action, state, next) => {
      next(action);
      
      // Save state after action is processed
      try {
        storage.setItem(key, JSON.stringify(state));
      } catch (error) {
        console.error('Failed to persist state:', error);
      }
    };
  }
}

/**
 * Helper functions for creating reducers
 */
export class StateHelpers {
  /**
   * Combine multiple reducers into one
   */
  static combineReducers<TState>(
    reducers: Record<keyof TState, StateReducer<TState[keyof TState]>>
  ): StateReducer<TState> {
    return (state: TState, action: IStateAction): TState => {
      let hasChanged = false;
      const newState = {} as TState;

      for (const key in reducers) {
        if (Object.prototype.hasOwnProperty.call(reducers, key)) {
          const reducer = reducers[key];
          const previousStateForKey = state[key];
          const newStateForKey = reducer(previousStateForKey, action);

          (newState as Record<string, unknown>)[key as string] = newStateForKey;
          hasChanged = hasChanged || newStateForKey !== previousStateForKey;
        }
      }

      return hasChanged ? newState : state;
    };
  }

  /**
   * Create a reducer from action handlers
   */
  static createReducer<TState>(
    initialState: TState,
    handlers: Record<string, (state: TState, action: IStateAction) => TState>
  ): StateReducer<TState> {
    return (state = initialState, action): TState => {
      const handler = handlers[action.type];
      return handler ? handler(state, action) : state;
    };
  }

  /**
   * Create an action creator function
   */
  static createAction<TPayload = undefined>(
    type: string
  ): TPayload extends undefined 
    ? () => IStateAction 
    : (payload: TPayload) => IStateAction {
    return ((payload?: TPayload) => ({
      type,
      payload,
      timestamp: Date.now()
    })) as TPayload extends undefined 
      ? () => IStateAction 
      : (payload: TPayload) => IStateAction;
  }

  /**
   * Create async action creator (thunk)
   */
  static createAsyncAction<TPayload = undefined>(
    type: string,
    asyncFn: (payload: TPayload) => Promise<unknown>
  ): (payload: TPayload) => IStateAction {
    return (payload: TPayload) => ({
      type,
      payload: async (dispatch: (action: IStateAction) => void) => {
        dispatch({ type: `${type}_PENDING` });
        try {
          const result = await asyncFn(payload);
          dispatch({ type: `${type}_SUCCESS`, payload: result });
          return result;
        } catch (error) {
          dispatch({ type: `${type}_ERROR`, payload: error });
          throw error;
        }
      }
    });
  }
}