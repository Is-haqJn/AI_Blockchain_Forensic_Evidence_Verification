# 🚀 QUICK ACCESS GUIDE - How to Test Your App

## 🔥 **Option 1: Local Development (FASTEST)**

Since Docker is having I/O issues, let's run the services locally for testing:

### **Step 1: Set Up Environment**
```bash
# Create environment file
cp .env.example .env

# Edit .env and set these critical values:
JWT_SECRET=your_secure_64_character_jwt_secret_here_change_this_now
POSTGRES_URL=postgresql://evidence_user:secure_password@localhost:5432/evidence_db
```

### **Step 2: Start Database (PostgreSQL)**
```bash
# Option A: Use Docker for just PostgreSQL
docker run --name evidence-postgres -e POSTGRES_DB=evidence_db -e POSTGRES_USER=evidence_user -e POSTGRES_PASSWORD=secure_password -p 5432:5432 -d postgres:15-alpine

# Option B: Install PostgreSQL locally
# Then create database and user as shown in SECURITY_HARDENING_GUIDE.md
```

### **Step 3: Start Blockchain Networks**
```bash
# Terminal 1: Chain A
npx hardhat node --port 8545

# Terminal 2: Chain B  
npx hardhat node --port 8546
```

### **Step 4: Deploy Smart Contracts**
```bash
# In a new terminal
npm run deploy
# This creates addresses.json with contract addresses
```

### **Step 5: Start FastAPI Service**
```bash
cd backend/fastapi
pip install -r requirements.txt
python app.py
# Runs on http://localhost:8000
```

### **Step 6: Start Web Service**
```bash
cd backend/web
npm install --legacy-peer-deps
npm run build
npm start
# Runs on http://localhost:3000
```

---

## 🌐 **Option 2: Access Running Docker Services**

If Docker services are running (check with `docker-compose ps`):

### **Service URLs:**
- **Web API**: http://localhost:3000
- **FastAPI**: http://localhost:8000  
- **Chain A**: http://localhost:8545
- **Chain B**: http://localhost:8546
- **PostgreSQL**: localhost:5432

---

## 🧪 **How to Test the Application**

### **1. Health Check**
```bash
# FastAPI health
curl http://localhost:8000/health

# Web service health  
curl http://localhost:3000/health
```

### **2. User Authentication**
```bash
# Login (default users: analyst/admin, password: secret)
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "analyst", "password": "secret"}'

# Save the returned JWT token
```

### **3. Upload and Verify Evidence**
```bash
# Upload file for verification
curl -X POST http://localhost:3000/verify \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -F "file=@path/to/your/image.jpg"
```

### **4. Register Evidence on Blockchain**
```bash
# Register evidence 
curl -X POST http://localhost:3000/evidence/register \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sha256": "your_file_hash", "filename": "evidence.jpg"}'
```

---

## 🔍 **API Endpoints Available**

### **Authentication**
- `POST /auth/login` - User login
- `POST /auth/logout` - User logout

### **Evidence Management**  
- `POST /verify` - Verify evidence (file upload or hash)
- `POST /evidence/register` - Register evidence on blockchain
- `GET /evidence/{sha256}` - Get evidence details
- `POST /evidence/{sha256}/custody` - Add custody event

### **Reporting**
- `GET /reports/{id}.pdf` - Download verification report

### **System**
- `GET /health` - System health check

---

## 🛠️ **Troubleshooting**

### **If Services Won't Start:**
```bash
# Check what's running
docker-compose ps
netstat -an | findstr "3000\|8000\|5432"

# Stop conflicting services
docker-compose down
```

### **Database Connection Issues:**
```bash
# Test PostgreSQL connection
psql postgresql://evidence_user:secure_password@localhost:5432/evidence_db

# Reset database
docker-compose down -v
docker-compose up -d postgres
```

### **JWT Token Issues:**
```bash
# Make sure JWT_SECRET is set in .env (not default)
# Generate new secret: openssl rand -hex 64
```

### **File Upload Issues:**
- Max file size: 10MB
- Allowed types: JPEG, PNG, TIFF
- Check CORS origins in .env

---

## 📱 **Frontend Testing (Optional)**

Create a simple HTML test page:

```html
<!DOCTYPE html>
<html>
<head>
    <title>Evidence Verification Test</title>
</head>
<body>
    <h1>AI Evidence Verification</h1>
    
    <!-- Login Form -->
    <div>
        <h3>Login</h3>
        <input type="text" id="username" placeholder="Username" value="analyst">
        <input type="password" id="password" placeholder="Password" value="secret">
        <button onclick="login()">Login</button>
    </div>
    
    <!-- File Upload -->
    <div>
        <h3>Upload Evidence</h3>
        <input type="file" id="fileInput" accept="image/*">
        <button onclick="uploadFile()">Verify Evidence</button>
    </div>
    
    <div id="results"></div>

    <script>
        let token = '';
        
        async function login() {
            const response = await fetch('http://localhost:3000/auth/login', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    username: document.getElementById('username').value,
                    password: document.getElementById('password').value
                })
            });
            
            const data = await response.json();
            if (data.token) {
                token = data.token;
                document.getElementById('results').innerHTML = 'Logged in successfully!';
            }
        }
        
        async function uploadFile() {
            const fileInput = document.getElementById('fileInput');
            const formData = new FormData();
            formData.append('file', fileInput.files[0]);
            
            const response = await fetch('http://localhost:3000/verify', {
                method: 'POST',
                headers: {'Authorization': `Bearer ${token}`},
                body: formData
            });
            
            const result = await response.json();
            document.getElementById('results').innerHTML = 
                '<pre>' + JSON.stringify(result, null, 2) + '</pre>';
        }
    </script>
</body>
</html>
```

---

## ⚡ **Quick Start Command**

```bash
# One-command local setup (after setting .env)
make start-local

# Or manually:
docker-compose up -d postgres anvil-chain-a anvil-chain-b
npm run deploy
cd backend/fastapi && python app.py &
cd backend/web && npm start
```

---

## 🎯 **What You Should See**

### **Successful Response Example:**
```json
{
  "report_id": "a1b2c3d4",
  "sha256": "abc123...",
  "ai_analysis": {
    "exif_issues": [],
    "phash_distance": 0.05,
    "model_score": 0.92,
    "risk": 0.15
  },
  "decision": "Accept",
  "reasons": ["High AI confidence", "No EXIF anomalies"],
  "chain_a_info": {
    "tx_hash": "0x123...",
    "block_number": 42
  },
  "generated_at": "2024-01-15T10:30:00Z"
}
```

This proves your **fully secured AI evidence verification system** is working! 🎉
