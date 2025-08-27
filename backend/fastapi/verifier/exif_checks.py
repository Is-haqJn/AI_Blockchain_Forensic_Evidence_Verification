"""
EXIF metadata extraction and validation for evidence verification
"""
import logging
from typing import List, Dict, Any, Optional
from PIL import Image
from PIL.ExifTags import TAGS
import os
from datetime import datetime

logger = logging.getLogger(__name__)

def extract_and_validate_exif(file_path: str) -> List[str]:
    """
    Extract EXIF metadata and identify potential issues
    
    Args:
        file_path: Path to image file
        
    Returns:
        List of EXIF issues/anomalies found
    """
    issues = []
    
    try:
        if not os.path.exists(file_path):
            issues.append("File not found for EXIF analysis")
            return issues
        
        # Open image and extract EXIF
        with Image.open(file_path) as image:
            exif_data = extract_exif_data(image)
            
            if not exif_data:
                issues.append("No EXIF data found")
                return issues
            
            # Validate EXIF data
            issues.extend(validate_exif_consistency(exif_data))
            issues.extend(check_exif_manipulation_signs(exif_data))
            issues.extend(validate_timestamp_consistency(exif_data))
            issues.extend(check_gps_data(exif_data))
            
    except Exception as e:
        logger.error(f"EXIF extraction failed: {str(e)}")
        issues.append(f"EXIF extraction error: {str(e)}")
    
    return issues

def extract_exif_data(image: Image.Image) -> Dict[str, Any]:
    """
    Extract EXIF data from PIL Image object
    
    Args:
        image: PIL Image object
        
    Returns:
        Dictionary of EXIF data with human-readable tags
    """
    exif_data = {}
    
    try:
        # Get EXIF data
        exif = image.getexif()
        
        if exif is not None:
            for tag_id in exif:
                tag = TAGS.get(tag_id, tag_id)
                data = exif.get(tag_id)
                
                # Handle special cases
                if isinstance(data, bytes):
                    try:
                        data = data.decode('utf-8')
                    except UnicodeDecodeError:
                        data = str(data)
                
                exif_data[tag] = data
                
    except Exception as e:
        logger.error(f"EXIF data extraction failed: {str(e)}")
    
    return exif_data

def validate_exif_consistency(exif_data: Dict[str, Any]) -> List[str]:
    """
    Check for inconsistencies in EXIF data
    
    Args:
        exif_data: Dictionary of EXIF data
        
    Returns:
        List of consistency issues found
    """
    issues = []
    
    try:
        # Check for required fields
        required_fields = ['Make', 'Model', 'DateTime']
        for field in required_fields:
            if field not in exif_data or not exif_data[field]:
                issues.append(f"Missing {field} in EXIF data")
        
        # Check camera make/model consistency
        make = exif_data.get('Make', '').upper()
        model = exif_data.get('Model', '').upper()
        
        if make and model:
            # Basic consistency check - model should contain or relate to make
            known_makes = {
                'CANON': ['CANON', 'EOS'],
                'NIKON': ['NIKON', 'D'],
                'SONY': ['SONY', 'ALPHA', 'DSC'],
                'APPLE': ['IPHONE'],
                'SAMSUNG': ['SAMSUNG', 'GALAXY', 'SM-']
            }
            
            if make in known_makes:
                if not any(keyword in model for keyword in known_makes[make]):
                    issues.append(f"Inconsistent camera make/model: {make}/{model}")
        
        # Check image dimensions consistency
        width = exif_data.get('ExifImageWidth') or exif_data.get('ImageWidth')
        height = exif_data.get('ExifImageHeight') or exif_data.get('ImageLength')
        
        if width and height:
            if width <= 0 or height <= 0:
                issues.append("Invalid image dimensions in EXIF")
        
    except Exception as e:
        logger.error(f"EXIF consistency validation failed: {str(e)}")
        issues.append(f"EXIF validation error: {str(e)}")
    
    return issues

def check_exif_manipulation_signs(exif_data: Dict[str, Any]) -> List[str]:
    """
    Check for signs of EXIF manipulation
    
    Args:
        exif_data: Dictionary of EXIF data
        
    Returns:
        List of manipulation indicators found
    """
    issues = []
    
    try:
        # Check for software modification indicators
        software = exif_data.get('Software', '')
        if software:
            manipulation_indicators = [
                'PHOTOSHOP', 'GIMP', 'PAINT', 'EDITOR', 'MODIFIED'
            ]
            
            for indicator in manipulation_indicators:
                if indicator in software.upper():
                    issues.append(f"Image editing software detected: {software}")
                    break
        
        # Check for unusual or suspicious values
        orientation = exif_data.get('Orientation')
        if orientation and orientation > 8:
            issues.append(f"Unusual orientation value: {orientation}")
        
        # Check for missing creation date
        datetime_original = exif_data.get('DateTimeOriginal')
        datetime_created = exif_data.get('DateTime')
        
        if not datetime_original and not datetime_created:
            issues.append("Missing creation timestamp")
        
        # Check for future dates
        if datetime_original:
            try:
                creation_date = datetime.strptime(datetime_original, '%Y:%m:%d %H:%M:%S')
                if creation_date > datetime.now():
                    issues.append(f"Future creation date: {datetime_original}")
            except ValueError:
                issues.append(f"Invalid date format: {datetime_original}")
        
    except Exception as e:
        logger.error(f"EXIF manipulation check failed: {str(e)}")
        issues.append(f"Manipulation check error: {str(e)}")
    
    return issues

def validate_timestamp_consistency(exif_data: Dict[str, Any]) -> List[str]:
    """
    Validate timestamp consistency in EXIF data
    
    Args:
        exif_data: Dictionary of EXIF data
        
    Returns:
        List of timestamp issues found
    """
    issues = []
    
    try:
        datetime_original = exif_data.get('DateTimeOriginal')
        datetime_created = exif_data.get('DateTime')
        datetime_digitized = exif_data.get('DateTimeDigitized')
        
        timestamps = []
        
        for dt_str in [datetime_original, datetime_created, datetime_digitized]:
            if dt_str:
                try:
                    dt = datetime.strptime(dt_str, '%Y:%m:%d %H:%M:%S')
                    timestamps.append(dt)
                except ValueError:
                    issues.append(f"Invalid timestamp format: {dt_str}")
        
        # Check for significant time differences between timestamps
        if len(timestamps) >= 2:
            time_diffs = []
            for i in range(len(timestamps)):
                for j in range(i + 1, len(timestamps)):
                    diff = abs((timestamps[i] - timestamps[j]).total_seconds())
                    time_diffs.append(diff)
            
            # Flag if timestamps differ by more than 1 hour
            max_diff = max(time_diffs) if time_diffs else 0
            if max_diff > 3600:  # 1 hour in seconds
                issues.append(f"Large timestamp discrepancy: {max_diff/3600:.1f} hours")
        
    except Exception as e:
        logger.error(f"Timestamp validation failed: {str(e)}")
        issues.append(f"Timestamp validation error: {str(e)}")
    
    return issues

def check_gps_data(exif_data: Dict[str, Any]) -> List[str]:
    """
    Check GPS data for privacy and consistency issues
    
    Args:
        exif_data: Dictionary of EXIF data
        
    Returns:
        List of GPS-related issues
    """
    issues = []
    
    try:
        # Check for GPS data presence
        gps_info = exif_data.get('GPSInfo')
        gps_latitude = exif_data.get('GPSLatitude')
        gps_longitude = exif_data.get('GPSLongitude')
        
        if not any([gps_info, gps_latitude, gps_longitude]):
            # No GPS data - this might be expected for privacy
            issues.append("Missing GPS data")
        else:
            # GPS data present - validate coordinates
            if gps_latitude and gps_longitude:
                try:
                    # Basic validation - coordinates should be reasonable
                    lat = float(str(gps_latitude).split()[0]) if gps_latitude else 0
                    lon = float(str(gps_longitude).split()[0]) if gps_longitude else 0
                    
                    if lat < -90 or lat > 90:
                        issues.append(f"Invalid latitude: {lat}")
                    
                    if lon < -180 or lon > 180:
                        issues.append(f"Invalid longitude: {lon}")
                        
                except (ValueError, IndexError):
                    issues.append("Invalid GPS coordinate format")
        
    except Exception as e:
        logger.error(f"GPS data check failed: {str(e)}")
        issues.append(f"GPS check error: {str(e)}")
    
    return issues

def sanitize_exif_for_storage(exif_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Remove sensitive information from EXIF data for storage
    
    Args:
        exif_data: Raw EXIF data dictionary
        
    Returns:
        Sanitized EXIF data with PII removed
    """
    sensitive_fields = [
        'GPSLatitude', 'GPSLongitude', 'GPSAltitude', 'GPSInfo',
        'UserComment', 'MakerNote', 'CameraOwnerName'
    ]
    
    sanitized = {}
    
    for key, value in exif_data.items():
        if key not in sensitive_fields:
            sanitized[key] = value
    
    return sanitized
