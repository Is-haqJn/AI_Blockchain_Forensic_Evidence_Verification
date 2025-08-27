"""
Tests for the FastAPI verifier service
"""
import pytest
import os
import tempfile
from io import BytesIO
from PIL import Image
import hashlib

from fastapi.testclient import TestClient
from app import app
from verifier.hashing import compute_sha256, compute_phash
from verifier.exif_checks import extract_and_validate_exif
from verifier.decision import DecisionEngine

client = TestClient(app)

@pytest.fixture
def sample_image():
    """Create a sample test image"""
    # Create a simple test image
    img = Image.new('RGB', (100, 100), color='red')
    img_bytes = BytesIO()
    img.save(img_bytes, format='JPEG')
    img_bytes.seek(0)
    return img_bytes.getvalue()

@pytest.fixture
def sample_image_file(sample_image):
    """Create a temporary file with sample image"""
    with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as f:
        f.write(sample_image)
        temp_path = f.name
    
    yield temp_path
    
    # Cleanup
    if os.path.exists(temp_path):
        os.unlink(temp_path)

class TestHealthEndpoint:
    """Test health check endpoint"""
    
    def test_health_check(self):
        """Test health endpoint returns correct response"""
        response = client.get("/health")
        assert response.status_code == 200
        
        data = response.json()
        assert data["status"] == "healthy"
        assert "timestamp" in data
        assert data["version"] == "1.0.0"

class TestHashingUtilities:
    """Test hashing utility functions"""
    
    def test_compute_sha256(self, sample_image):
        """Test SHA-256 computation"""
        sha256_hash = compute_sha256(sample_image)
        
        # Verify it's a valid hex string of correct length
        assert len(sha256_hash) == 64
        assert all(c in '0123456789abcdef' for c in sha256_hash.lower())
        
        # Verify consistency
        assert compute_sha256(sample_image) == sha256_hash
    
    def test_compute_phash(self, sample_image):
        """Test perceptual hash computation"""
        phash_distance = compute_phash(sample_image)
        
        # Should return an integer distance
        assert isinstance(phash_distance, int)
        assert 0 <= phash_distance <= 64

class TestEXIFValidation:
    """Test EXIF validation functions"""
    
    def test_extract_exif_from_simple_image(self, sample_image_file):
        """Test EXIF extraction from simple image"""
        issues = extract_and_validate_exif(sample_image_file)
        
        # Simple generated image should have issues (no EXIF data)
        assert isinstance(issues, list)
        assert len(issues) > 0
        assert any("No EXIF data" in issue for issue in issues)
    
    def test_extract_exif_nonexistent_file(self):
        """Test EXIF extraction with non-existent file"""
        issues = extract_and_validate_exif("/nonexistent/file.jpg")
        
        assert len(issues) > 0
        assert any("File not found" in issue for issue in issues)

class TestDecisionEngine:
    """Test decision engine logic"""
    
    def test_decision_engine_initialization(self):
        """Test decision engine initializes with correct thresholds"""
        engine = DecisionEngine()
        
        thresholds = engine.get_thresholds()
        assert 'accept_threshold' in thresholds
        assert 'flag_threshold' in thresholds
        assert thresholds['accept_threshold'] < thresholds['flag_threshold']
    
    def test_risk_calculation(self):
        """Test risk score calculation"""
        engine = DecisionEngine()
        
        # Test low risk scenario
        low_risk = engine.calculate_risk(
            model_score=0.1,
            phash_distance=2,
            exif_anomaly_count=0
        )
        assert 0.0 <= low_risk <= 1.0
        assert low_risk < 0.3
        
        # Test high risk scenario
        high_risk = engine.calculate_risk(
            model_score=0.9,
            phash_distance=50,
            exif_anomaly_count=5
        )
        assert 0.0 <= high_risk <= 1.0
        assert high_risk > 0.6
    
    def test_decision_making(self):
        """Test decision making logic"""
        engine = DecisionEngine()
        
        # Mock AI analysis for low risk
        class MockLowRiskAnalysis:
            risk = 0.2
            exif_issues = []
            phash_distance = 1
            model_score = 0.1
        
        decision = engine.make_decision(MockLowRiskAnalysis())
        assert decision['decision'] == 'Accept'
        assert decision['risk_score'] == 0.2
        
        # Mock AI analysis for high risk
        class MockHighRiskAnalysis:
            risk = 0.8
            exif_issues = ['Missing EXIF', 'Invalid timestamp']
            phash_distance = 30
            model_score = 0.9
        
        decision = engine.make_decision(MockHighRiskAnalysis())
        assert decision['decision'] == 'Reject'
        assert decision['risk_score'] == 0.8
        assert len(decision['reasons']) > 0

class TestVerifyEndpoint:
    """Test the main verify endpoint"""
    
    def test_verify_with_file_upload(self, sample_image):
        """Test verification with file upload"""
        files = {'file': ('test.jpg', BytesIO(sample_image), 'image/jpeg')}
        response = client.post("/verify", files=files)
        
        assert response.status_code == 200
        
        data = response.json()
        assert 'sha256' in data
        assert 'ai' in data
        assert 'decision' in data
        assert 'reasons' in data
        assert 'report_id' in data
        assert 'thresholds' in data
        
        # Verify decision is one of the valid options
        assert data['decision'] in ['Accept', 'Flag', 'Reject']
    
    def test_verify_with_sha256_only(self):
        """Test verification with SHA-256 hash only"""
        test_hash = "a" * 64  # Valid hex hash
        response = client.post("/verify", json={"sha256": test_hash})
        
        assert response.status_code == 200
        
        data = response.json()
        assert data['sha256'] == test_hash
    
    def test_verify_without_input(self):
        """Test verification without file or hash"""
        response = client.post("/verify")
        
        assert response.status_code == 400
        assert "Either file upload or SHA-256 hash is required" in response.json()['detail']
    
    def test_verify_with_invalid_file_type(self):
        """Test verification with invalid file type"""
        files = {'file': ('test.txt', BytesIO(b'not an image'), 'text/plain')}
        response = client.post("/verify", files=files)
        
        assert response.status_code == 415
        assert "Unsupported file type" in response.json()['detail']
    
    def test_verify_with_large_file(self):
        """Test verification with oversized file"""
        # Create a large file (larger than MAX_FILE_SIZE)
        large_content = b'x' * (11 * 1024 * 1024)  # 11MB
        files = {'file': ('large.jpg', BytesIO(large_content), 'image/jpeg')}
        
        response = client.post("/verify", files=files)
        
        assert response.status_code == 413
        assert "File too large" in response.json()['detail']

class TestEvidenceRegistration:
    """Test evidence registration endpoint"""
    
    def test_register_evidence(self, sample_image):
        """Test evidence registration"""
        files = {'file': ('evidence.jpg', BytesIO(sample_image), 'image/jpeg')}
        response = client.post("/evidence/register", files=files)
        
        assert response.status_code == 200
        
        data = response.json()
        assert 'sha256' in data
        assert 'tx_hash_a' in data
        assert len(data['sha256']) == 64
        assert data['tx_hash_a'].startswith('0x')

class TestCustodyEvents:
    """Test custody event endpoint"""
    
    def test_add_custody_event(self):
        """Test adding custody event"""
        test_hash = "a" * 64
        custody_data = {
            "event_type": "transfer",
            "notes": "Transferred to lab for analysis"
        }
        
        response = client.post(f"/evidence/{test_hash}/custody", json=custody_data)
        
        assert response.status_code == 200
        
        data = response.json()
        assert 'tx_hash_a' in data
        assert 'event_id' in data
        assert data['tx_hash_a'].startswith('0x')

class TestReportEndpoint:
    """Test report generation endpoint"""
    
    def test_get_report_not_implemented(self):
        """Test report endpoint returns not implemented"""
        response = client.get("/reports/test123.pdf")
        
        assert response.status_code == 501
        assert "not implemented" in response.json()['detail']

if __name__ == "__main__":
    pytest.main([__file__, "-v"])
