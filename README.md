# AI-Assisted Cross-Chain Evidence Verification MVP

A secure, minimal viable product for forensic evidence verification using AI analysis and cross-chain anchoring. This system implements the PRD requirements for a master's thesis defense-ready MVP.

## 🏗️ Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Chain A       │    │   Chain B       │    │   Relayer       │
│ EvidenceRegistry│◄──►│ AnchorRegistry  │◄──►│   Service       │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         ▲                        ▲                        ▲
         │                        │                        │
         ▼                        ▼                        ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   FastAPI       │    │   Web Service   │    │   PostgreSQL    │
│  Verifier       │◄──►│   API Gateway   │◄──►│   Database      │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

### Components

- **Chain A**: EvidenceRegistry contract for evidence registration and custody events
- **Chain B**: AnchorRegistry contract for Merkle root anchoring
- **FastAPI Service**: AI-powered verification with hashing, EXIF, and perceptual hashing
- **Web Service**: API gateway, authentication, and report generation
- **Relayer**: Cross-chain proof anchoring service (300s intervals)
- **PostgreSQL**: Evidence metadata, reports, and audit trails

## 🚀 Quick Start

### Prerequisites

- Docker and Docker Compose
- Node.js 18+ and npm
- Python 3.11+
- Git

### 1. Clone and Setup

```bash
git clone <repository-url>
cd ai-crosschain-evidence
cp .env.example .env
# Edit .env with your configuration if needed
```

### 2. Install Dependencies

```bash
# Install Node.js dependencies
npm install

# Install Python dependencies (for local development)
cd backend/fastapi
pip install -r requirements.txt
cd ../..
```

### 3. Start Infrastructure

```bash
# Start all services (Anvil chains, PostgreSQL, APIs)
docker-compose up -d

# Check all services are healthy
docker-compose ps
```

### 4. Deploy Smart Contracts

```bash
# Wait for Anvil nodes to be ready (30-60 seconds)
# Deploy contracts to both chains
npm run deploy

# Verify deployment
cat addresses.json
```

### 5. Verify System

```bash
# Check API health
curl http://localhost:8000/health  # FastAPI
curl http://localhost:3000/health  # Web Service

# Run a quick verification test
curl -X POST http://localhost:8000/verify \
  -H "Content-Type: application/json" \
  -d '{"sha256": "a123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}'
```

## 🧪 Testing

### Contract Tests

```bash
# Run all contract tests
npm test

# Run specific contract tests
npx hardhat test test/contracts/EvidenceRegistry.t.ts
npx hardhat test test/contracts/AnchorRegistry.t.ts
```

### Service Tests

```bash
# FastAPI tests
cd backend/fastapi
pytest tests/ -v

# Web service tests (if implemented)
cd ../web
npm test
```

### Integration Tests

```bash
# Test evidence registration flow
curl -X POST http://localhost:3000/api/evidence/register \
  -H "Authorization: Bearer <token>" \
  -F "file=@test-image.jpg"

# Test verification flow
curl -X POST http://localhost:3000/api/verify \
  -F "file=@test-image.jpg"
```

## 📊 API Documentation

### Authentication

```bash
# Login to get JWT token
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "analyst", "password": "secret"}'
```

### Evidence Management

```bash
# Register evidence
POST /api/evidence/register
Content-Type: multipart/form-data
Authorization: Bearer <token>

# Add custody event
POST /api/evidence/{sha256}/custody
Content-Type: application/json
Authorization: Bearer <token>
Body: {"eventType": "transfer", "notes": "Transferred to lab"}

# Get evidence details
GET /api/evidence/{sha256}
Authorization: Bearer <token>
```

### Verification

```bash
# Verify by file upload
POST /api/verify
Content-Type: multipart/form-data
Body: file=<image-file>

# Verify by hash
POST /api/verify
Content-Type: application/json
Body: {"sha256": "<hash>"}
```

### Reports

```bash
# Download PDF report
GET /api/reports/{reportId}.pdf

# Get metrics
GET /api/metrics
Authorization: Bearer <token>

# Get anchor status
GET /api/anchor/status
Authorization: Bearer <token>
```

## 🔧 Development

### File Structure

```
ai-crosschain-evidence/
├── contracts/                    # Solidity smart contracts
│   ├── EvidenceRegistry.sol     # Chain A evidence storage
│   └── AnchorRegistry.sol       # Chain B anchor storage
├── scripts/                     # Deployment and automation
│   ├── deploy.ts               # Contract deployment
│   └── relayer.ts              # Cross-chain relayer
├── backend/
│   ├── fastapi/                # AI verification service
│   │   ├── app.py             # Main FastAPI application
│   │   ├── verifier/          # AI verification modules
│   │   └── tests/             # Python tests
│   └── web/                   # Node.js API gateway
│       ├── src/               # TypeScript source
│       └── package.json       # Dependencies
├── test/                      # Contract tests
├── infra/                     # Docker infrastructure
├── docs/                      # Documentation
└── docker-compose.yml         # Service orchestration
```

### Adding New Features

1. **Smart Contracts**: Update contracts in `contracts/`, redeploy with `npm run deploy`
2. **AI Analysis**: Add new checks in `backend/fastapi/verifier/`
3. **API Endpoints**: Add routes in `backend/web/src/routes.ts`
4. **Tests**: Add tests in respective `test/` directories

### Code Quality

```bash
# Install pre-commit hooks
pip install pre-commit
pre-commit install

# Run linting
npm run lint                    # TypeScript/JavaScript
cd backend/fastapi && flake8 .  # Python
```

### Security Scanning

```bash
# Solidity security analysis
npm run slither

# Python security scan
cd backend/fastapi
bandit -r .

# Node.js vulnerability audit
cd ../web
npm audit
```

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `CHAIN_A_RPC` | Chain A RPC endpoint | `http://localhost:8545` |
| `CHAIN_B_RPC` | Chain B RPC endpoint | `http://localhost:8546` |
| `POSTGRES_URL` | Database connection | `postgresql://...` |
| `ANCHOR_INTERVAL` | Relayer interval (seconds) | `300` |
| `DECISION_ACCEPT_THRESHOLD` | Accept threshold | `0.30` |
| `DECISION_FLAG_THRESHOLD` | Flag threshold | `0.60` |
| `JWT_SECRET` | JWT signing secret | `change-in-production` |
| `UPLOAD_MAX_SIZE` | Max file size (bytes) | `10485760` |

### Decision Policy

The system uses a weighted risk calculation:

```
risk = 0.4 × AI_model_score + 0.35 × normalized_pHash + 0.25 × EXIF_anomaly
```

- **Accept**: risk < 0.30
- **Flag**: 0.30 ≤ risk ≤ 0.60  
- **Reject**: risk > 0.60

## 🔍 Monitoring

### Service Health

```bash
# Check all service health
docker-compose ps

# View logs
docker-compose logs fastapi-service
docker-compose logs web-service
docker-compose logs relayer-service
```

### Database Access

```bash
# Connect to PostgreSQL
docker-compose exec postgres psql -U evidence_user -d evidence_db

# View evidence records
SELECT sha256_hash, filename, registered_at FROM evidence;

# View verification stats
SELECT * FROM get_verification_stats();
```

### Blockchain Monitoring

```bash
# Check Chain A (port 8545)
curl -X POST http://localhost:8545 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'

# Check Chain B (port 8546)  
curl -X POST http://localhost:8546 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
```

## 🐛 Troubleshooting

### Common Issues

**Services not starting:**
```bash
# Check Docker daemon is running
docker --version

# Check port conflicts
netstat -tulpn | grep :8545
netstat -tulpn | grep :8546

# Restart services
docker-compose down
docker-compose up -d
```

**Contract deployment fails:**
```bash
# Ensure Anvil nodes are healthy
docker-compose ps
docker-compose logs anvil-chain-a

# Check private key in .env
grep PRIVATE_KEY .env
```

**Tests failing:**
```bash
# Clean and reinstall
npm run clean
npm install
npm run compile

# Check test dependencies
cd backend/fastapi
pip install -r requirements.txt
```

**Relayer not anchoring:**
```bash
# Check relayer logs
docker-compose logs relayer-service

# Verify addresses.json exists
cat addresses.json

# Check chain connectivity
curl http://localhost:8545
curl http://localhost:8546
```

### Performance Optimization

- **File uploads**: Increase `UPLOAD_MAX_SIZE` for larger evidence files
- **AI processing**: Tune decision thresholds based on your dataset
- **Anchoring**: Adjust `ANCHOR_INTERVAL` for faster/slower anchoring
- **Database**: Add indexes for frequently queried fields

## 📚 Academic Usage

This MVP is designed for master's thesis defense with:

- **Quantifiable metrics**: Accuracy, latency, gas costs
- **Reproducible results**: Pinned dependencies, deterministic decisions  
- **Defensible architecture**: Security analysis, test coverage
- **Documentation**: Complete API docs, deployment guide

### Key Metrics to Measure

1. **AI Performance**: Accuracy, Precision, Recall, F1 score
2. **Blockchain**: Transaction confirmation time, gas costs, anchor latency
3. **System**: p95 verification time, throughput, error rates

## 📄 License

MIT License - see LICENSE file for details

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make changes with tests
4. Run pre-commit hooks
5. Submit a pull request

---

**For questions or issues, please check the troubleshooting section or create an issue in the repository.**
