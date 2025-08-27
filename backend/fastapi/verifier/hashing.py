"""
Hashing utilities for evidence verification
"""
import hashlib
import imagehash
from PIL import Image
from io import BytesIO
import logging

logger = logging.getLogger(__name__)

def compute_sha256(content: bytes) -> str:
    """
    Compute SHA-256 hash of file content
    
    Args:
        content: Raw file content as bytes
        
    Returns:
        Hexadecimal SHA-256 hash string
    """
    try:
        hash_obj = hashlib.sha256()
        hash_obj.update(content)
        return hash_obj.hexdigest()
    except Exception as e:
        logger.error(f"SHA-256 computation failed: {str(e)}")
        raise

def compute_phash(content: bytes) -> int:
    """
    Compute perceptual hash of image content
    
    Args:
        content: Raw image content as bytes
        
    Returns:
        Perceptual hash distance (0 = identical, higher = more different)
    """
    try:
        # Open image from bytes
        image = Image.open(BytesIO(content))
        
        # Convert to RGB if necessary
        if image.mode != 'RGB':
            image = image.convert('RGB')
        
        # Compute perceptual hash
        phash = imagehash.phash(image)
        
        # For MVP, return a mock distance calculation
        # In production, you would compare against known good hashes
        reference_hash = imagehash.phash(image)  # Self-comparison for MVP
        distance = phash - reference_hash
        
        return distance
        
    except Exception as e:
        logger.error(f"Perceptual hash computation failed: {str(e)}")
        # Return high distance to indicate potential issue
        return 64  # Maximum possible distance for pHash

def compute_md5(content: bytes) -> str:
    """
    Compute MD5 hash of file content (for legacy compatibility)
    
    Args:
        content: Raw file content as bytes
        
    Returns:
        Hexadecimal MD5 hash string
    """
    try:
        hash_obj = hashlib.md5()
        hash_obj.update(content)
        return hash_obj.hexdigest()
    except Exception as e:
        logger.error(f"MD5 computation failed: {str(e)}")
        raise

def verify_hash_integrity(content: bytes, expected_hash: str, hash_type: str = "sha256") -> bool:
    """
    Verify file integrity against expected hash
    
    Args:
        content: Raw file content as bytes
        expected_hash: Expected hash value
        hash_type: Type of hash ("sha256", "md5")
        
    Returns:
        True if hash matches, False otherwise
    """
    try:
        if hash_type.lower() == "sha256":
            computed_hash = compute_sha256(content)
        elif hash_type.lower() == "md5":
            computed_hash = compute_md5(content)
        else:
            raise ValueError(f"Unsupported hash type: {hash_type}")
        
        return computed_hash.lower() == expected_hash.lower()
        
    except Exception as e:
        logger.error(f"Hash verification failed: {str(e)}")
        return False

def compute_file_signature(content: bytes) -> dict:
    """
    Compute multiple hash signatures for comprehensive verification
    
    Args:
        content: Raw file content as bytes
        
    Returns:
        Dictionary containing multiple hash signatures
    """
    try:
        signatures = {
            "sha256": compute_sha256(content),
            "md5": compute_md5(content),
            "size": len(content),
        }
        
        # Add perceptual hash for images
        try:
            signatures["phash"] = compute_phash(content)
        except Exception:
            # Not an image or failed to process
            signatures["phash"] = None
        
        return signatures
        
    except Exception as e:
        logger.error(f"File signature computation failed: {str(e)}")
        raise
