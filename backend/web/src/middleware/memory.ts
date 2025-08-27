import { Request, Response, NextFunction } from 'express';
import { createLogger } from 'winston';
import fs from 'fs';
import path from 'path';

const logger = createLogger({
  level: 'info',
  format: require('winston').format.json(),
  defaultMeta: { service: 'memory-manager' }
});

// Memory monitoring and cleanup
export class MemoryManager {
  private static instance: MemoryManager;
  private tempFiles: Set<string> = new Set();
  private cleanupInterval: NodeJS.Timeout;
  private memoryCheckInterval: NodeJS.Timeout;

  private constructor() {
    // Cleanup temp files every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupTempFiles();
    }, 5 * 60 * 1000);

    // Memory check every minute
    this.memoryCheckInterval = setInterval(() => {
      this.checkMemoryUsage();
    }, 60 * 1000);

    // Cleanup on process exit
    process.on('exit', () => this.cleanup());
    process.on('SIGINT', () => this.cleanup());
    process.on('SIGTERM', () => this.cleanup());
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception:', error);
      this.cleanup();
      process.exit(1);
    });
  }

  public static getInstance(): MemoryManager {
    if (!MemoryManager.instance) {
      MemoryManager.instance = new MemoryManager();
    }
    return MemoryManager.instance;
  }

  // Track temporary files for cleanup
  public trackTempFile(filePath: string): void {
    this.tempFiles.add(filePath);
  }

  // Remove temp file from tracking and filesystem
  public removeTempFile(filePath: string): void {
    this.tempFiles.delete(filePath);
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.debug('Temp file removed:', { filePath });
      }
    } catch (error) {
      logger.warn('Failed to remove temp file:', { filePath, error });
    }
  }

  // Cleanup all tracked temp files
  private cleanupTempFiles(): void {
    const filesToRemove = Array.from(this.tempFiles);
    let removedCount = 0;

    filesToRemove.forEach(filePath => {
      try {
        if (fs.existsSync(filePath)) {
          const stats = fs.statSync(filePath);
          const fileAge = Date.now() - stats.mtime.getTime();
          
          // Remove files older than 10 minutes
          if (fileAge > 10 * 60 * 1000) {
            fs.unlinkSync(filePath);
            this.tempFiles.delete(filePath);
            removedCount++;
          }
        } else {
          // File doesn't exist, remove from tracking
          this.tempFiles.delete(filePath);
        }
      } catch (error) {
        logger.warn('Error during temp file cleanup:', { filePath, error });
        this.tempFiles.delete(filePath);
      }
    });

    if (removedCount > 0) {
      logger.info('Temp file cleanup completed:', { removedCount, remainingFiles: this.tempFiles.size });
    }
  }

  // Monitor memory usage and log warnings
  private checkMemoryUsage(): void {
    const usage = process.memoryUsage();
    const heapUsedMB = Math.round(usage.heapUsed / 1024 / 1024);
    const heapTotalMB = Math.round(usage.heapTotal / 1024 / 1024);
    const rssMB = Math.round(usage.rss / 1024 / 1024);

    // Log memory stats
    logger.debug('Memory usage:', {
      heapUsed: `${heapUsedMB} MB`,
      heapTotal: `${heapTotalMB} MB`,
      rss: `${rssMB} MB`,
      external: `${Math.round(usage.external / 1024 / 1024)} MB`
    });

    // Warn if memory usage is high
    if (heapUsedMB > 500) {
      logger.warn('High memory usage detected:', { heapUsedMB, rssMB });
      
      // Force garbage collection if available
      if (global.gc) {
        global.gc();
        logger.info('Garbage collection triggered');
      }
    }

    // Critical memory usage - cleanup temp files immediately
    if (heapUsedMB > 800) {
      logger.error('Critical memory usage - performing emergency cleanup:', { heapUsedMB });
      this.cleanupTempFiles();
    }
  }

  // Force cleanup all resources
  private cleanup(): void {
    logger.info('Performing final cleanup...');
    
    // Clear intervals
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    if (this.memoryCheckInterval) {
      clearInterval(this.memoryCheckInterval);
    }

    // Remove all temp files
    this.tempFiles.forEach(filePath => {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (error) {
        logger.warn('Failed to cleanup temp file on exit:', { filePath, error });
      }
    });

    this.tempFiles.clear();
    logger.info('Cleanup completed');
  }
}

// Middleware to track and cleanup request resources
export const resourceTracker = (req: Request, res: Response, next: NextFunction) => {
  const memoryManager = MemoryManager.getInstance();
  const requestId = req.headers['x-request-id'] || `req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  // Track request start time and memory
  const startTime = Date.now();
  const startMemory = process.memoryUsage();
  
  // Add cleanup function to request
  (req as any).cleanup = (filePath?: string) => {
    if (filePath) {
      memoryManager.removeTempFile(filePath);
    }
  };

  // Track request completion
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const endMemory = process.memoryUsage();
    const memoryDiff = endMemory.heapUsed - startMemory.heapUsed;
    
    logger.debug('Request completed:', {
      requestId,
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      memoryDelta: `${Math.round(memoryDiff / 1024)} KB`
    });

    // Warn about requests that use excessive memory
    if (memoryDiff > 50 * 1024 * 1024) { // 50MB
      logger.warn('High memory usage request:', {
        requestId,
        method: req.method,
        url: req.url,
        memoryDelta: `${Math.round(memoryDiff / 1024 / 1024)} MB`
      });
    }
  });

  // Handle request errors
  res.on('error', (error: Error) => {
    logger.error('Request error:', {
      requestId,
      method: req.method,
      url: req.url,
      error: error.message
    });
  });

  next();
};

// File upload cleanup middleware
export const fileUploadCleanup = (req: Request, res: Response, next: NextFunction) => {
  const memoryManager = MemoryManager.getInstance();
  
  // Track uploaded files for cleanup
  const originalEnd = res.end.bind(res);
  res.end = function(chunk?: any, encoding?: any, cb?: any) {
    // Cleanup any temp files created during request
    if ((req as any).tempFiles) {
      (req as any).tempFiles.forEach((filePath: string) => {
        memoryManager.removeTempFile(filePath);
      });
    }
    
    // Cleanup multer files if they exist
    if (req.file) {
      // Multer memory storage doesn't create files, but we track the buffer
      logger.debug('Multer file processed:', {
        filename: req.file.originalname,
        size: req.file.size,
        mimetype: req.file.mimetype
      });
    }
    
    if (req.files && Array.isArray(req.files)) {
      req.files.forEach(file => {
        logger.debug('Multer file processed:', {
          filename: file.originalname,
          size: file.size,
          mimetype: file.mimetype
        });
      });
    }
    
    // Handle different call signatures
    if (typeof encoding === 'function') {
      return originalEnd(chunk, encoding);
    } else if (typeof cb === 'function') {
      return originalEnd(chunk, encoding, cb);
    } else {
      return originalEnd(chunk);
    }
  };
  
  next();
};

// Buffer size limiting for large uploads
export const bufferSizeLimit = (maxBufferSize: number) => {
  return (req: Request, res: Response, next: NextFunction) => {
    let totalSize = 0;
    
    req.on('data', (chunk: Buffer) => {
      totalSize += chunk.length;
      
      if (totalSize > maxBufferSize) {
        req.destroy();
        res.status(413).json({
          error: 'Request entity too large',
          maxSize: maxBufferSize,
          receivedSize: totalSize
        });
        return;
      }
    });
    
    next();
  };
};

// Initialize memory manager
export const memoryManager = MemoryManager.getInstance();
