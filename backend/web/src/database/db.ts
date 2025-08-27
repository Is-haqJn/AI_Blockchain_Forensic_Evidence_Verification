import { Pool, PoolClient } from 'pg';
import bcrypt from 'bcryptjs';
import { createLogger } from 'winston';

const logger = createLogger({
  level: 'info',
  format: require('winston').format.json(),
  defaultMeta: { service: 'database' }
});

// Database connection pool
class DatabaseManager {
  private pool: Pool;
  private static instance: DatabaseManager;

  private constructor() {
    const connectionString = process.env.POSTGRES_URL;
    if (!connectionString) {
      throw new Error('POSTGRES_URL environment variable is required');
    }

    this.pool = new Pool({
      connectionString,
      max: 20, // Maximum number of clients in pool
      idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
      connectionTimeoutMillis: 2000, // Return error after 2 seconds if connection could not be established
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
    });

    // Handle pool errors
    this.pool.on('error', (err) => {
      logger.error('Unexpected error on idle client', err);
    });

    // Test connection on startup
    this.testConnection();
  }

  public static getInstance(): DatabaseManager {
    if (!DatabaseManager.instance) {
      DatabaseManager.instance = new DatabaseManager();
    }
    return DatabaseManager.instance;
  }

  private async testConnection(): Promise<void> {
    try {
      const client = await this.pool.connect();
      await client.query('SELECT NOW()');
      client.release();
      logger.info('Database connection established successfully');
    } catch (error) {
      logger.error('Failed to connect to database:', error);
      throw error;
    }
  }

  public async query(text: string, params?: any[]): Promise<any> {
    const start = Date.now();
    try {
      const res = await this.pool.query(text, params);
      const duration = Date.now() - start;
      logger.debug('Executed query', { text, duration, rows: res.rowCount });
      return res;
    } catch (error) {
      logger.error('Database query error:', { text, error });
      throw error;
    }
  }

  public async getClient(): Promise<PoolClient> {
    return await this.pool.connect();
  }

  public async close(): Promise<void> {
    await this.pool.end();
    logger.info('Database pool closed');
  }
}

// User management with proper security
export class UserManager {
  private db: DatabaseManager;

  constructor() {
    this.db = DatabaseManager.getInstance();
  }

  async authenticateUser(username: string, password: string): Promise<{ user: any; token?: string } | null> {
    try {
      // Use parameterized query to prevent SQL injection
      const result = await this.db.query(
        'SELECT id, username, password_hash, role, is_active, last_login FROM users WHERE username = $1 AND is_active = true',
        [username]
      );

      if (result.rows.length === 0) {
        // Log failed attempt but don't reveal if user exists
        logger.warn('Authentication failed for username:', { username });
        return null;
      }

      const user = result.rows[0];
      const isValidPassword = await bcrypt.compare(password, user.password_hash);

      if (!isValidPassword) {
        logger.warn('Authentication failed - invalid password:', { username, userId: user.id });
        return null;
      }

      // Update last login
      await this.db.query(
        'UPDATE users SET last_login = NOW(), login_count = login_count + 1 WHERE id = $1',
        [user.id]
      );

      // Return user without password hash
      const { password_hash, ...safeUser } = user;
      
      logger.info('User authenticated successfully:', { username, userId: user.id });
      return { user: safeUser };

    } catch (error) {
      logger.error('Authentication error:', { username, error });
      throw new Error('Authentication failed');
    }
  }

  async createUser(username: string, password: string, role: string = 'analyst'): Promise<any> {
    try {
      // Check if user already exists
      const existingUser = await this.db.query(
        'SELECT id FROM users WHERE username = $1',
        [username]
      );

      if (existingUser.rows.length > 0) {
        throw new Error('User already exists');
      }

      // Hash password with salt rounds = 12
      const passwordHash = await bcrypt.hash(password, 12);

      // Insert new user
      const result = await this.db.query(
        `INSERT INTO users (username, password_hash, role, is_active, created_at) 
         VALUES ($1, $2, $3, true, NOW()) 
         RETURNING id, username, role, created_at`,
        [username, passwordHash, role]
      );

      const newUser = result.rows[0];
      logger.info('User created successfully:', { username, userId: newUser.id, role });
      
      return newUser;
    } catch (error) {
      logger.error('User creation error:', { username, error });
      throw error;
    }
  }

  async getUserById(userId: number): Promise<any | null> {
    try {
      const result = await this.db.query(
        'SELECT id, username, role, is_active, created_at, last_login FROM users WHERE id = $1',
        [userId]
      );

      return result.rows.length > 0 ? result.rows[0] : null;
    } catch (error) {
      logger.error('Get user error:', { userId, error });
      throw error;
    }
  }

  async logActivity(userId: number, action: string, details?: any): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO user_activity_log (user_id, action, details, timestamp) 
         VALUES ($1, $2, $3, NOW())`,
        [userId, action, details ? JSON.stringify(details) : null]
      );
    } catch (error) {
      logger.error('Activity logging error:', { userId, action, error });
      // Don't throw - logging failures shouldn't break the main flow
    }
  }
}

// Evidence management with proper security
export class EvidenceManager {
  private db: DatabaseManager;

  constructor() {
    this.db = DatabaseManager.getInstance();
  }

  async storeEvidence(data: {
    sha256: string;
    filename: string;
    filesize: number;
    mimetype: string;
    userId: number;
    chainATx?: string;
    chainABlock?: number;
  }): Promise<any> {
    const client = await this.db.getClient();
    
    try {
      await client.query('BEGIN');

      // Check if evidence already exists
      const existing = await client.query(
        'SELECT id FROM evidence WHERE sha256_hash = $1',
        [data.sha256]
      );

      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        throw new Error('Evidence already exists');
      }

      // Insert evidence record
      const evidenceResult = await client.query(
        `INSERT INTO evidence (sha256_hash, filename, file_size, mime_type, uploaded_by, uploaded_at, chain_a_tx_hash, chain_a_block_number) 
         VALUES ($1, $2, $3, $4, $5, NOW(), $6, $7) 
         RETURNING id, sha256_hash, uploaded_at`,
        [data.sha256, data.filename, data.filesize, data.mimetype, data.userId, data.chainATx, data.chainABlock]
      );

      const evidence = evidenceResult.rows[0];

      // Log custody event
      await client.query(
        `INSERT INTO custody_events (evidence_id, event_type, user_id, notes, timestamp) 
         VALUES ($1, 'UPLOAD', $2, $3, NOW())`,
        [evidence.id, data.userId, `File uploaded: ${data.filename}`]
      );

      await client.query('COMMIT');
      
      logger.info('Evidence stored successfully:', { 
        evidenceId: evidence.id, 
        sha256: data.sha256, 
        userId: data.userId 
      });

      return evidence;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Evidence storage error:', { sha256: data.sha256, error });
      throw error;
    } finally {
      client.release();
    }
  }

  async getEvidence(sha256: string): Promise<any | null> {
    try {
      const result = await this.db.query(
        `SELECT e.*, u.username as uploaded_by_username 
         FROM evidence e 
         JOIN users u ON e.uploaded_by = u.id 
         WHERE e.sha256_hash = $1`,
        [sha256]
      );

      return result.rows.length > 0 ? result.rows[0] : null;
    } catch (error) {
      logger.error('Get evidence error:', { sha256, error });
      throw error;
    }
  }

  async addCustodyEvent(evidenceId: number, eventType: string, userId: number, notes?: string): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO custody_events (evidence_id, event_type, user_id, notes, timestamp) 
         VALUES ($1, $2, $3, $4, NOW())`,
        [evidenceId, eventType, userId, notes]
      );

      logger.info('Custody event logged:', { evidenceId, eventType, userId });
    } catch (error) {
      logger.error('Custody event error:', { evidenceId, eventType, userId, error });
      throw error;
    }
  }
}

// Report management
export class ReportManager {
  private db: DatabaseManager;

  constructor() {
    this.db = DatabaseManager.getInstance();
  }

  async storeVerificationReport(data: {
    reportId: string;
    evidenceId: number;
    userId: number;
    aiAnalysis: any;
    decision: string;
    riskScore: number;
    chainAInfo?: any;
    chainBInfo?: any;
  }): Promise<any> {
    try {
      const result = await this.db.query(
        `INSERT INTO verification_reports (
          report_id, evidence_id, created_by, ai_analysis, decision, risk_score, 
          chain_a_info, chain_b_info, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW()) 
        RETURNING id, report_id, created_at`,
        [
          data.reportId,
          data.evidenceId,
          data.userId,
          JSON.stringify(data.aiAnalysis),
          data.decision,
          data.riskScore,
          data.chainAInfo ? JSON.stringify(data.chainAInfo) : null,
          data.chainBInfo ? JSON.stringify(data.chainBInfo) : null
        ]
      );

      const report = result.rows[0];
      logger.info('Verification report stored:', { reportId: data.reportId, evidenceId: data.evidenceId });
      
      return report;
    } catch (error) {
      logger.error('Report storage error:', { reportId: data.reportId, error });
      throw error;
    }
  }

  async getReport(reportId: string): Promise<any | null> {
    try {
      const result = await this.db.query(
        `SELECT vr.*, e.sha256_hash, e.filename, u.username as created_by_username
         FROM verification_reports vr
         JOIN evidence e ON vr.evidence_id = e.id
         JOIN users u ON vr.created_by = u.id
         WHERE vr.report_id = $1`,
        [reportId]
      );

      return result.rows.length > 0 ? result.rows[0] : null;
    } catch (error) {
      logger.error('Get report error:', { reportId, error });
      throw error;
    }
  }
}

// Export singleton instances
export const db = DatabaseManager.getInstance();
export const userManager = new UserManager();
export const evidenceManager = new EvidenceManager();
export const reportManager = new ReportManager();
