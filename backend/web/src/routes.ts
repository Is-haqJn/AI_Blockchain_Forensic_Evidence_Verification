import { Router, Request, Response } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import { ethers } from 'ethers';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

import { generatePDFReport } from './report';

const router = Router();

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: parseInt(process.env.UPLOAD_MAX_SIZE || '10485760'), // 10MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = process.env.ALLOWED_MIME_TYPES?.split(',') || [
      'image/jpeg',
      'image/png',
      'image/tiff'
    ];
    
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  }
});

// FastAPI service URL
const FASTAPI_URL = process.env.FASTAPI_URL || 'http://localhost:8000';

// JWT middleware
const authenticateToken = (req: Request, res: Response, next: any) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'default-secret', (err: any, user: any) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    (req as any).user = user;
    next();
  });
};

// Authentication routes
router.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }

    // TODO: Implement proper user authentication with database
    // For MVP, use simple hardcoded credentials
    const validUsers = {
      'analyst': '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', // password: secret
      'admin': '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'
    };

    const hashedPassword = validUsers[username as keyof typeof validUsers];
    
    if (!hashedPassword || !await bcrypt.compare(password, hashedPassword)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { username, role: username === 'admin' ? 'admin' : 'analyst' },
      process.env.JWT_SECRET || 'default-secret',
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: { username, role: username === 'admin' ? 'admin' : 'analyst' }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Evidence registration
router.post('/evidence/register', authenticateToken, upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'File is required' });
    }

    // Forward to FastAPI service
    const formData = new FormData();
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
    formData.append('file', blob, req.file.originalname);

    const response = await axios.post(`${FASTAPI_URL}/evidence/register`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    // TODO: Store registration in database
    console.log('Evidence registered:', response.data);

    res.json(response.data);

  } catch (error) {
    console.error('Evidence registration error:', error);
    if (axios.isAxiosError(error) && error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Registration failed' });
    }
  }
});

// Add custody event
router.post('/evidence/:sha256/custody', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { sha256 } = req.params;
    const { eventType, notes } = req.body;

    if (!eventType) {
      return res.status(400).json({ error: 'Event type is required' });
    }

    // Forward to FastAPI service
    const response = await axios.post(`${FASTAPI_URL}/evidence/${sha256}/custody`, {
      event_type: eventType,
      notes: notes || ''
    });

    // TODO: Store custody event in database
    console.log('Custody event added:', response.data);

    res.json(response.data);

  } catch (error) {
    console.error('Custody event error:', error);
    if (axios.isAxiosError(error) && error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Custody event failed' });
    }
  }
});

// Get evidence details
router.get('/evidence/:sha256', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { sha256 } = req.params;

    // TODO: Implement database query for evidence details
    // For MVP, return mock data
    const mockEvidence = {
      sha256,
      metadata: {
        mime: 'image/jpeg',
        size: 123456,
        exif: {
          Make: 'NIKON',
          Model: 'D3500',
          CreateDate: '2024:10:02 14:05:03'
        }
      },
      custodyTrail: [
        {
          actor: '0x1234...5678',
          eventType: 'registration',
          notes: 'Initial evidence registration',
          timestamp: '2025-08-26T16:00:00Z'
        }
      ],
      registeredAt: '2025-08-26T16:00:00Z'
    };

    res.json(mockEvidence);

  } catch (error) {
    console.error('Get evidence error:', error);
    res.status(500).json({ error: 'Failed to retrieve evidence' });
  }
});

// Verify evidence
router.post('/verify', upload.single('file'), async (req: Request, res: Response) => {
  try {
    let requestData: any = {};

    if (req.file) {
      // File upload verification
      const formData = new FormData();
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
      formData.append('file', blob, req.file.originalname);

      const response = await axios.post(`${FASTAPI_URL}/verify`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      requestData = response.data;
    } else if (req.body.sha256) {
      // SHA-256 hash verification
      const response = await axios.post(`${FASTAPI_URL}/verify`, {
        sha256: req.body.sha256
      });

      requestData = response.data;
    } else {
      return res.status(400).json({ error: 'Either file or SHA-256 hash is required' });
    }

    // TODO: Store verification result in database
    console.log('Verification completed:', requestData.report_id);

    res.json(requestData);

  } catch (error) {
    console.error('Verification error:', error);
    if (axios.isAxiosError(error) && error.response) {
      res.status(error.response.status).json(error.response.data);
    } else {
      res.status(500).json({ error: 'Verification failed' });
    }
  }
});

// Generate and download report
router.get('/reports/:reportId.pdf', async (req: Request, res: Response) => {
  try {
    const { reportId } = req.params;

    // TODO: Retrieve report data from database
    // For MVP, generate mock report
    const mockReportData = {
      reportId,
      evidence: {
        sha256: 'a'.repeat(64),
        filename: 'evidence.jpg'
      },
      ai: {
        exifIssues: ['Missing GPS data'],
        phashDistance: 12,
        modelScore: 0.71,
        risk: 0.58
      },
      chainA: {
        txHash: '0x' + 'a'.repeat(64),
        block: 12345
      },
      chainB: {
        anchorTx: '0x' + 'b'.repeat(64),
        merklePath: ['0xa', '0xb']
      },
      decision: 'Flag',
      reasons: ['Inconsistent EXIF', 'High model score'],
      generatedAt: new Date().toISOString()
    };

    const pdfBuffer = await generatePDFReport(mockReportData);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="report-${reportId}.pdf"`);
    res.send(pdfBuffer);

  } catch (error) {
    console.error('Report generation error:', error);
    res.status(500).json({ error: 'Report generation failed' });
  }
});

// Get metrics
router.get('/metrics', authenticateToken, async (req: Request, res: Response) => {
  try {
    // TODO: Implement actual metrics collection
    const mockMetrics = {
      totalVerifications: 42,
      acceptedCount: 25,
      flaggedCount: 12,
      rejectedCount: 5,
      averageVerificationTime: 2.3,
      lastUpdated: new Date().toISOString()
    };

    res.json(mockMetrics);

  } catch (error) {
    console.error('Metrics error:', error);
    res.status(500).json({ error: 'Failed to retrieve metrics' });
  }
});

// Get anchor status
router.get('/anchor/status', authenticateToken, async (req: Request, res: Response) => {
  try {
    // TODO: Implement actual anchor status from relayer
    const mockStatus = {
      lastAnchorBlock: 12345,
      nextAnchorIn: 180, // seconds
      pendingEvidence: 3,
      anchorInterval: 300,
      relayerStatus: 'active',
      lastUpdated: new Date().toISOString()
    };

    res.json(mockStatus);

  } catch (error) {
    console.error('Anchor status error:', error);
    res.status(500).json({ error: 'Failed to retrieve anchor status' });
  }
});

// Error handling for multer
router.use((error: any, req: Request, res: Response, next: any) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File too large' });
    }
    return res.status(400).json({ error: error.message });
  }
  
  if (error.message.includes('Unsupported file type')) {
    return res.status(415).json({ error: error.message });
  }
  
  next(error);
});

export default router;
