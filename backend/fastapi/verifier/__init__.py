"""
Verifier package for AI-assisted evidence verification
"""

__version__ = "1.0.0"
__author__ = "Is-haq Mohammed"

from .hashing import compute_sha256, compute_phash
from .exif_checks import extract_and_validate_exif
from .decision import DecisionEngine

__all__ = [
    "compute_sha256",
    "compute_phash", 
    "extract_and_validate_exif",
    "DecisionEngine"
]
