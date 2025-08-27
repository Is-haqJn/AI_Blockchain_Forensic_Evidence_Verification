"""
FastAPI Verifier Service for AI-Assisted Evidence Verification
"""
import os
import hashlib
import logging
from typing import Dict, Any, Optional
from datetime import datetime
import tempfile

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, Body
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import uvicorn

from verifier.hashing import compute_sha256, compute_phash
from verifier.exif_checks import extract_and_validate_exif
from verifier.decision import DecisionEngine

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Evidence Verifier API",
    description="AI-Assisted Cross-Chain Evidence Verification Service",
    version="1.0.0"
)

# Configure CORS - Allow frontend access
origins = ["*"]  # Allow all origins for development
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize decision engine
decision_engine = DecisionEngine()

# Pydantic models
class HealthResponse(BaseModel):
    status: str = "healthy"
    timestamp: str
    version: str = "1.0.0"

class VerifyRequest(BaseModel):
    sha256: Optional[str] = Field(None, description="SHA-256 hash of file to verify")

class AIAnalysis(BaseModel):
    exif_issues: list[str] = Field(default_factory=list)
    phash_distance: int = 0
    model_score: float = 0.0
    risk: float = 0.0

class ChainAInfo(BaseModel):
    tx_hash: Optional[str] = None
    block: Optional[int] = None
    exists: bool = False

class ChainBInfo(BaseModel):
    anchor_tx: Optional[str] = None
    merkle_path: list[str] = Field(default_factory=list)
    anchored: bool = False

class VerifyResponse(BaseModel):
    sha256: str
    ai: AIAnalysis
    chain_a: ChainAInfo
    chain_b: ChainBInfo
    decision: str
    reasons: list[str]
    report_id: str
    thresholds: Dict[str, float]

class EvidenceRegistration(BaseModel):
    sha256: str
    tx_hash_a: str

class CustodyEvent(BaseModel):
    event_type: str
    notes: str = ""

class CustodyResponse(BaseModel):
    tx_hash_a: str
    event_id: str

# Configuration
MAX_FILE_SIZE = int(os.getenv("UPLOAD_MAX_SIZE", "10485760"))  # 10MB
ALLOWED_MIME_TYPES = os.getenv("ALLOWED_MIME_TYPES", "image/jpeg,image/png,image/tiff").split(",")

def validate_file(file: UploadFile) -> None:
    """Validate uploaded file size and type"""
    if file.size and file.size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413, 
            detail=f"File too large. Maximum size: {MAX_FILE_SIZE} bytes"
        )
    
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type. Allowed types: {ALLOWED_MIME_TYPES}"
        )

@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint"""
    return HealthResponse(
        status="healthy",
        timestamp=datetime.utcnow().isoformat()
    )

@app.get("/")
async def root():
    """Root endpoint with API information"""
    return {
        "service": "AI Evidence Verification System",
        "version": "1.0.0",
        "endpoints": {
            "health": "/health",
            "verify": "/verify (POST)",
            "register": "/evidence/register (POST)",
            "custody": "/evidence/{sha256}/custody (POST)",
            "report": "/reports/{id}.pdf (GET)"
        },
        "gui": "Open frontend/index.html in your browser for a web interface"
    }

@app.get("/verify")
async def verify_get():
    """GET endpoint for browser access - explains how to use the API"""
    return {
        "message": "This endpoint requires POST method",
        "usage": {
            "file_upload": "POST /verify with multipart/form-data containing 'file'",
            "hash_verify": "POST /verify with JSON body containing 'sha256' field"
        },
        "gui": "Open frontend/index.html in your browser for a web interface",
        "example_curl": [
            "curl -X POST http://localhost:8000/verify -F 'file=@image.jpg'",
            "curl -X POST http://localhost:8000/verify -H 'Content-Type: application/json' -d '{\"sha256\":\"abc123...\"}'"
        ]
    }

@app.post("/verify", response_model=VerifyResponse)
async def verify_evidence(
    file: Optional[UploadFile] = File(None),
    request: Optional[VerifyRequest] = None
):
    """
    Verify evidence integrity using AI analysis and blockchain proofs
    """
    try:
        sha256_hash = None
        
        if file:
            # Validate uploaded file
            validate_file(file)
            
            # Read file content
            content = await file.read()
            
            # Compute SHA-256
            sha256_hash = compute_sha256(content)
            logger.info(f"Computed SHA-256 for uploaded file: {sha256_hash}")
            
            # Save to temporary file for analysis
            with tempfile.NamedTemporaryFile(delete=False, suffix=f".{file.filename.split('.')[-1]}") as temp_file:
                temp_file.write(content)
                temp_path = temp_file.name
            
        elif request and request.sha256:
            sha256_hash = request.sha256
            temp_path = None
            logger.info(f"Verifying by SHA-256 hash: {sha256_hash}")
        else:
            raise HTTPException(
                status_code=400,
                detail="Either file upload or SHA-256 hash is required"
            )

        # Perform AI analysis
        ai_analysis = await analyze_evidence(temp_path, content if file else None)
        
        # Check blockchain records (mock implementation for MVP)
        chain_a_info = await check_chain_a_record(sha256_hash)
        chain_b_info = await check_chain_b_anchor(sha256_hash)
        
        # Make decision
        decision_result = decision_engine.make_decision(ai_analysis)
        
        # Generate report ID
        report_id = hashlib.sha256(
            f"{sha256_hash}{datetime.utcnow().isoformat()}".encode()
        ).hexdigest()[:16]
        
        # Clean up temp file
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)
        
        # Get thresholds and flatten the weights
        thresholds_data = decision_engine.get_thresholds()
        thresholds_response = {
            'accept_threshold': thresholds_data['accept_threshold'],
            'flag_threshold': thresholds_data['flag_threshold'],
            'model_score_weight': thresholds_data['weights']['model_score'],
            'phash_weight': thresholds_data['weights']['phash_distance'],
            'exif_weight': thresholds_data['weights']['exif_anomaly']
        }
        
        return VerifyResponse(
            sha256=sha256_hash,
            ai=ai_analysis,
            chain_a=chain_a_info,
            chain_b=chain_b_info,
            decision=decision_result["decision"],
            reasons=decision_result["reasons"],
            report_id=report_id,
            thresholds=thresholds_response
        )
        
    except Exception as e:
        logger.error(f"Verification failed: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Verification failed: {str(e)}")

async def analyze_evidence(file_path: Optional[str], content: Optional[bytes]) -> AIAnalysis:
    """Perform AI analysis on evidence"""
    try:
        exif_issues = []
        phash_distance = 0
        model_score = 0.0
        
        if file_path and content:
            # EXIF analysis
            exif_issues = extract_and_validate_exif(file_path)
            
            # Perceptual hash analysis
            phash_distance = compute_phash(content)
            
            # Mock AI model score (replace with actual model inference)
            model_score = 0.25  # Low risk score for MVP
        else:
            # For hash-only verification, use default values
            model_score = 0.0  # Assume low risk for known hashes
            phash_distance = 0
            exif_issues = []
        
        # Calculate combined risk score
        risk = decision_engine.calculate_risk(
            model_score=model_score,
            phash_distance=phash_distance,
            exif_anomaly_count=len(exif_issues)
        )
        
        return AIAnalysis(
            exif_issues=exif_issues,
            phash_distance=phash_distance,
            model_score=model_score,
            risk=risk
        )
        
    except Exception as e:
        logger.error(f"AI analysis failed: {str(e)}")
        # Return a default analysis with risk score
        return AIAnalysis(
            exif_issues=[],
            phash_distance=0,
            model_score=0.0,
            risk=0.5  # Default medium risk on error
        )

async def check_chain_a_record(sha256_hash: str) -> ChainAInfo:
    """Check if evidence exists on Chain A (mock implementation)"""
    # TODO: Implement actual blockchain query
    return ChainAInfo(
        tx_hash="0x1234567890abcdef",
        block=12345,
        exists=True
    )

async def check_chain_b_anchor(sha256_hash: str) -> ChainBInfo:
    """Check if evidence is anchored on Chain B (mock implementation)"""
    # TODO: Implement actual blockchain query and Merkle proof verification
    return ChainBInfo(
        anchor_tx="0xfedcba0987654321",
        merkle_path=["0xa", "0xb"],
        anchored=True
    )

@app.post("/evidence/register", response_model=EvidenceRegistration)
async def register_evidence(file: UploadFile = File(...)):
    """Register new evidence on Chain A"""
    try:
        validate_file(file)
        
        content = await file.read()
        sha256_hash = compute_sha256(content)
        
        # TODO: Implement blockchain registration
        tx_hash = "0x" + hashlib.sha256(f"register_{sha256_hash}".encode()).hexdigest()
        
        logger.info(f"Registered evidence: {sha256_hash}")
        
        return EvidenceRegistration(
            sha256=sha256_hash,
            tx_hash_a=tx_hash
        )
        
    except Exception as e:
        logger.error(f"Evidence registration failed: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Registration failed: {str(e)}")

@app.post("/evidence/{sha256}/custody", response_model=CustodyResponse)
async def add_custody_event(sha256: str, event: CustodyEvent):
    """Add custody event for evidence"""
    try:
        # TODO: Implement blockchain custody event
        tx_hash = "0x" + hashlib.sha256(f"custody_{sha256}_{event.event_type}".encode()).hexdigest()
        event_id = hashlib.sha256(f"{sha256}{datetime.utcnow().isoformat()}".encode()).hexdigest()[:8]
        
        logger.info(f"Added custody event for {sha256}: {event.event_type}")
        
        return CustodyResponse(
            tx_hash_a=tx_hash,
            event_id=event_id
        )
        
    except Exception as e:
        logger.error(f"Custody event failed: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Custody event failed: {str(e)}")

@app.get("/reports/{report_id}.pdf")
async def get_report(report_id: str):
    """Generate and return PDF report (stub)"""
    # TODO: Implement PDF generation
    raise HTTPException(status_code=501, detail="PDF report generation not implemented")

if __name__ == "__main__":
    host = os.getenv("FASTAPI_HOST", "0.0.0.0")
    port = int(os.getenv("FASTAPI_PORT", "8000"))
    
    uvicorn.run(
        "app:app",
        host=host,
        port=port,
        reload=True,
        log_level="info"
    )
