/**
 * Structured logging framework with multiple transports
 * Consumer-driven log levels, formats, and destinations
 */

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface ILogEntry {
  level: LogLevel;
  message: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
  context?: string;
  correlationId?: string;
  error?: Error;
}

export interface ILogTransport {
  name: string;
  write(entry: ILogEntry): Promise<void> | void;
  flush?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

export interface ILogFormatter {
  format(entry: ILogEntry): string;
}

export interface ILogger {
  trace(message: string, meta?: Record<string, unknown>): void;
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, error?: Error | Record<string, unknown>): void;
  fatal(message: string, error?: Error | Record<string, unknown>): void;
  child(context: string, persistentMeta?: Record<string, unknown>): ILogger;
}

/**
 * Console transport
 */
export class ConsoleTransport implements ILogTransport {
  name = 'Console';
  
  constructor(
    private formatter: ILogFormatter,
    private colorize: boolean = true
  ) {}

  write(entry: ILogEntry): void {
    const formatted = this.formatter.format(entry);
    const colorized = this.colorize ? this.colorizeByLevel(formatted, entry.level) : formatted;
    
    switch (entry.level) {
      case 'trace':
      case 'debug':
        console.debug(colorized);
        break;
      case 'info':
        console.info(colorized);
        break;
      case 'warn':
        console.warn(colorized);
        break;
      case 'error':
      case 'fatal':
        console.error(colorized);
        break;
    }
  }

  private colorizeByLevel(message: string, level: LogLevel): string {
    if (typeof window !== 'undefined') return message; // No colors in browser
    
    const colors = {
      trace: '\x1b[90m',    // gray
      debug: '\x1b[36m',    // cyan
      info: '\x1b[32m',     // green
      warn: '\x1b[33m',     // yellow
      error: '\x1b[31m',    // red
      fatal: '\x1b[35m'     // magenta
    };
    
    const reset = '\x1b[0m';
    return `${colors[level]}${message}${reset}`;
  }
}

/**
 * JSON formatter
 */
export class JsonFormatter implements ILogFormatter {
  format(entry: ILogEntry): string {
    const logObject = {
      timestamp: entry.timestamp.toISOString(),
      level: entry.level,
      message: entry.message,
      context: entry.context,
      correlationId: entry.correlationId,
      ...entry.metadata,
      ...(entry.error && {
        error: {
          name: entry.error.name,
          message: entry.error.message,
          stack: entry.error.stack
        }
      })
    };
    
    return JSON.stringify(logObject);
  }
}

/**
 * Simple text formatter
 */
export class SimpleFormatter implements ILogFormatter {
  constructor(private includeTimestamp: boolean = true) {}

  format(entry: ILogEntry): string {
    const parts: string[] = [];
    
    if (this.includeTimestamp) {
      parts.push(`[${entry.timestamp.toISOString()}]`);
    }
    
    parts.push(`[${entry.level.toUpperCase()}]`);
    
    if (entry.context) {
      parts.push(`[${entry.context}]`);
    }
    
    parts.push(entry.message);
    
    if (entry.metadata && Object.keys(entry.metadata).length > 0) {
      parts.push(JSON.stringify(entry.metadata));
    }
    
    if (entry.error) {
      parts.push(`Error: ${entry.error.message}`);
      if (entry.error.stack) {
        parts.push(`Stack: ${entry.error.stack}`);
      }
    }
    
    return parts.join(' ');
  }
}

/**
 * File transport (for Node.js environments)
 */
export class FileTransport implements ILogTransport {
  name = 'File';
  private writeQueue: string[] = [];
  private writing = false;

  constructor(
    private formatter: ILogFormatter,
    private filePath: string,
    private maxFileSize: number = 10 * 1024 * 1024 // 10MB
  ) {}

  async write(entry: ILogEntry): Promise<void> {
    const formatted = this.formatter.format(entry);
    this.writeQueue.push(formatted + '\n');
    
    if (!this.writing) {
      await this.processQueue();
    }
  }

  async flush(): Promise<void> {
    await this.processQueue();
  }

  private async processQueue(): Promise<void> {
    if (this.writing || this.writeQueue.length === 0) return;
    
    this.writing = true;
    
    try {
      // In a real implementation, you'd write to filesystem
      // For now, we'll just clear the queue
      const entries = this.writeQueue.splice(0);
      
      // Simulate async file writing
      await new Promise(resolve => setTimeout(resolve, 10));
      
      console.log(`Would write ${entries.length} log entries to ${this.filePath}`);
    } finally {
      this.writing = false;
    }
  }
}

/**
 * Main Logger implementation
 */
export class Logger implements ILogger {
  private transports: ILogTransport[] = [];
  private minLevel: LogLevel = 'info';
  private correlationId?: string;
  
  private static levelPriority: Record<LogLevel, number> = {
    trace: 0,
    debug: 1,
    info: 2,
    warn: 3,
    error: 4,
    fatal: 5
  };

  constructor(
    private context?: string,
    private persistentMeta?: Record<string, unknown>
  ) {}

  addTransport(transport: ILogTransport): void {
    this.transports.push(transport);
  }

  setMinLevel(level: LogLevel): void {
    this.minLevel = level;
  }

  setCorrelationId(correlationId: string): void {
    this.correlationId = correlationId;
  }

  trace(message: string, meta?: Record<string, unknown>): void {
    this.log('trace', message, meta);
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.log('debug', message, meta);
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.log('info', message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.log('warn', message, meta);
  }

  error(message: string, error?: Error | Record<string, unknown>): void {
    let errorObj: Error | undefined;
    let meta: Record<string, unknown> | undefined;
    
    if (error instanceof Error) {
      errorObj = error;
    } else if (error) {
      meta = error;
    }
    
    this.log('error', message, meta, errorObj);
  }

  fatal(message: string, error?: Error | Record<string, unknown>): void {
    let errorObj: Error | undefined;
    let meta: Record<string, unknown> | undefined;
    
    if (error instanceof Error) {
      errorObj = error;
    } else if (error) {
      meta = error;
    }
    
    this.log('fatal', message, meta, errorObj);
  }

  child(context: string, persistentMeta?: Record<string, unknown>): ILogger {
    const childContext = this.context ? `${this.context}:${context}` : context;
    const childMeta = { ...this.persistentMeta, ...persistentMeta };
    
    const childLogger = new Logger(childContext, childMeta);
    childLogger.transports = this.transports;
    childLogger.minLevel = this.minLevel;
    childLogger.correlationId = this.correlationId;
    
    return childLogger;
  }

  private log(
    level: LogLevel, 
    message: string, 
    meta?: Record<string, unknown>, 
    error?: Error
  ): void {
    if (!this.shouldLog(level)) return;
    
    const entry: ILogEntry = {
      level,
      message,
      timestamp: new Date(),
      context: this.context,
      correlationId: this.correlationId,
      metadata: { ...this.persistentMeta, ...meta },
      error
    };
    
    // Write to all transports
    for (const transport of this.transports) {
      try {
        const result = transport.write(entry);
        if (result instanceof Promise) {
          result.catch(err => {
            console.error(`Error in log transport ${transport.name}:`, err);
          });
        }
      } catch (err) {
        console.error(`Error in log transport ${transport.name}:`, err);
      }
    }
  }

  private shouldLog(level: LogLevel): boolean {
    return Logger.levelPriority[level] >= Logger.levelPriority[this.minLevel];
  }
}

/**
 * Logger factory for creating configured loggers
 */
export class LoggerFactory {
  private static instance: LoggerFactory;
  private defaultTransports: ILogTransport[] = [];
  private defaultLevel: LogLevel = 'info';

  static getInstance(): LoggerFactory {
    if (!LoggerFactory.instance) {
      LoggerFactory.instance = new LoggerFactory();
    }
    return LoggerFactory.instance;
  }

  configure(options: {
    level?: LogLevel;
    transports?: ILogTransport[];
  }): void {
    if (options.level) {
      this.defaultLevel = options.level;
    }
    
    if (options.transports) {
      this.defaultTransports = options.transports;
    }
  }

  createLogger(context?: string, meta?: Record<string, unknown>): ILogger {
    const logger = new Logger(context, meta);
    
    for (const transport of this.defaultTransports) {
      logger.addTransport(transport);
    }
    
    logger.setMinLevel(this.defaultLevel);
    
    return logger;
  }

  getDefaultLogger(): ILogger {
    return this.createLogger();
  }
}