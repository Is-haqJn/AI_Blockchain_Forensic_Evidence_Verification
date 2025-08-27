"""
Perceptual hashing utilities for image similarity detection
"""
import logging
from typing import Optional, List, Tuple
import imagehash
from PIL import Image
from io import BytesIO
import numpy as np

logger = logging.getLogger(__name__)

class PerceptualHashAnalyzer:
    """
    Analyzer for perceptual hashing and image similarity detection
    """
    
    def __init__(self):
        self.hash_size = 8  # Standard pHash size
        self.similarity_threshold = 10  # Hamming distance threshold
    
    def compute_phash(self, image_content: bytes) -> Optional[str]:
        """
        Compute perceptual hash of image
        
        Args:
            image_content: Raw image bytes
            
        Returns:
            Hexadecimal string representation of pHash, or None if failed
        """
        try:
            image = Image.open(BytesIO(image_content))
            
            # Convert to RGB if necessary
            if image.mode != 'RGB':
                image = image.convert('RGB')
            
            # Compute perceptual hash
            phash = imagehash.phash(image, hash_size=self.hash_size)
            
            return str(phash)
            
        except Exception as e:
            logger.error(f"pHash computation failed: {str(e)}")
            return None
    
    def compute_multiple_hashes(self, image_content: bytes) -> dict:
        """
        Compute multiple types of perceptual hashes for robustness
        
        Args:
            image_content: Raw image bytes
            
        Returns:
            Dictionary containing different hash types
        """
        hashes = {}
        
        try:
            image = Image.open(BytesIO(image_content))
            
            # Convert to RGB if necessary
            if image.mode != 'RGB':
                image = image.convert('RGB')
            
            # Compute different hash types
            hashes['phash'] = str(imagehash.phash(image, hash_size=self.hash_size))
            hashes['ahash'] = str(imagehash.average_hash(image, hash_size=self.hash_size))
            hashes['dhash'] = str(imagehash.dhash(image, hash_size=self.hash_size))
            hashes['whash'] = str(imagehash.whash(image, hash_size=self.hash_size))
            
        except Exception as e:
            logger.error(f"Multiple hash computation failed: {str(e)}")
            # Return empty hashes on failure
            for hash_type in ['phash', 'ahash', 'dhash', 'whash']:
                hashes[hash_type] = None
        
        return hashes
    
    def calculate_hamming_distance(self, hash1: str, hash2: str) -> int:
        """
        Calculate Hamming distance between two hashes
        
        Args:
            hash1: First hash string
            hash2: Second hash string
            
        Returns:
            Hamming distance (number of differing bits)
        """
        try:
            # Convert hex strings to ImageHash objects
            h1 = imagehash.hex_to_hash(hash1)
            h2 = imagehash.hex_to_hash(hash2)
            
            return h1 - h2
            
        except Exception as e:
            logger.error(f"Hamming distance calculation failed: {str(e)}")
            return 64  # Maximum possible distance
    
    def is_similar(self, hash1: str, hash2: str, threshold: Optional[int] = None) -> bool:
        """
        Check if two images are similar based on hash distance
        
        Args:
            hash1: First image hash
            hash2: Second image hash  
            threshold: Custom similarity threshold (default: instance threshold)
            
        Returns:
            True if images are considered similar
        """
        if threshold is None:
            threshold = self.similarity_threshold
        
        distance = self.calculate_hamming_distance(hash1, hash2)
        return distance <= threshold
    
    def analyze_image_modifications(self, original_content: bytes, modified_content: bytes) -> dict:
        """
        Analyze modifications between original and potentially modified image
        
        Args:
            original_content: Original image bytes
            modified_content: Potentially modified image bytes
            
        Returns:
            Analysis results including similarity scores and modification indicators
        """
        analysis = {
            'is_identical': False,
            'is_similar': False,
            'hamming_distances': {},
            'modification_indicators': [],
            'confidence_score': 0.0
        }
        
        try:
            # Compute hashes for both images
            original_hashes = self.compute_multiple_hashes(original_content)
            modified_hashes = self.compute_multiple_hashes(modified_content)
            
            # Calculate distances for each hash type
            distances = []
            for hash_type in ['phash', 'ahash', 'dhash', 'whash']:
                if original_hashes[hash_type] and modified_hashes[hash_type]:
                    distance = self.calculate_hamming_distance(
                        original_hashes[hash_type], 
                        modified_hashes[hash_type]
                    )
                    analysis['hamming_distances'][hash_type] = distance
                    distances.append(distance)
            
            if distances:
                avg_distance = sum(distances) / len(distances)
                min_distance = min(distances)
                max_distance = max(distances)
                
                # Determine similarity
                analysis['is_identical'] = min_distance == 0
                analysis['is_similar'] = avg_distance <= self.similarity_threshold
                
                # Calculate confidence score (inverse of average distance)
                analysis['confidence_score'] = max(0, 1 - (avg_distance / 64))
                
                # Identify modification indicators
                if max_distance > 20:
                    analysis['modification_indicators'].append('Significant structural changes detected')
                
                if max_distance - min_distance > 15:
                    analysis['modification_indicators'].append('Inconsistent hash distances suggest targeted modifications')
                
                if avg_distance > 5 and avg_distance <= 15:
                    analysis['modification_indicators'].append('Minor modifications detected')
                elif avg_distance > 15:
                    analysis['modification_indicators'].append('Major modifications detected')
            
        except Exception as e:
            logger.error(f"Image modification analysis failed: {str(e)}")
            analysis['modification_indicators'].append(f'Analysis error: {str(e)}')
        
        return analysis
    
    def detect_potential_forgery(self, image_content: bytes, reference_hashes: List[str]) -> dict:
        """
        Detect potential forgery by comparing against known reference hashes
        
        Args:
            image_content: Image to analyze
            reference_hashes: List of known good image hashes
            
        Returns:
            Forgery detection results
        """
        results = {
            'is_potential_forgery': False,
            'similarity_matches': [],
            'risk_score': 0.0,
            'indicators': []
        }
        
        try:
            # Compute hash of input image
            image_hash = self.compute_phash(image_content)
            
            if not image_hash:
                results['indicators'].append('Failed to compute image hash')
                results['risk_score'] = 1.0
                return results
            
            # Compare against reference hashes
            min_distance = float('inf')
            closest_matches = []
            
            for ref_hash in reference_hashes:
                distance = self.calculate_hamming_distance(image_hash, ref_hash)
                
                if distance < min_distance:
                    min_distance = distance
                
                if distance <= self.similarity_threshold * 2:  # Relaxed threshold for detection
                    closest_matches.append({
                        'reference_hash': ref_hash,
                        'distance': distance,
                        'similarity': 1 - (distance / 64)
                    })
            
            results['similarity_matches'] = closest_matches
            
            # Determine forgery risk
            if min_distance <= 5:
                results['indicators'].append('Very similar to known image')
                results['risk_score'] = 0.9
                results['is_potential_forgery'] = True
            elif min_distance <= 15:
                results['indicators'].append('Similar to known image')
                results['risk_score'] = 0.6
            else:
                results['indicators'].append('No similar images found in reference set')
                results['risk_score'] = 0.1
        
        except Exception as e:
            logger.error(f"Forgery detection failed: {str(e)}")
            results['indicators'].append(f'Detection error: {str(e)}')
            results['risk_score'] = 0.5  # Medium risk on error
        
        return results

# Global analyzer instance
phash_analyzer = PerceptualHashAnalyzer()

def compute_image_phash(image_content: bytes) -> str:
    """
    Convenience function to compute pHash of image
    
    Args:
        image_content: Raw image bytes
        
    Returns:
        Perceptual hash string
    """
    return phash_analyzer.compute_phash(image_content) or ""

def calculate_image_similarity(content1: bytes, content2: bytes) -> float:
    """
    Calculate similarity score between two images
    
    Args:
        content1: First image bytes
        content2: Second image bytes
        
    Returns:
        Similarity score (0.0 to 1.0, where 1.0 is identical)
    """
    try:
        hash1 = phash_analyzer.compute_phash(content1)
        hash2 = phash_analyzer.compute_phash(content2)
        
        if not hash1 or not hash2:
            return 0.0
        
        distance = phash_analyzer.calculate_hamming_distance(hash1, hash2)
        return max(0.0, 1.0 - (distance / 64))
        
    except Exception as e:
        logger.error(f"Similarity calculation failed: {str(e)}")
        return 0.0
