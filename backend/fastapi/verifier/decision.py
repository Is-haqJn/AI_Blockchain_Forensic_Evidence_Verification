"""
Decision engine for evidence verification using AI analysis and blockchain proofs
"""
import os
import logging
from typing import Dict, Any, List
from dataclasses import dataclass

logger = logging.getLogger(__name__)

@dataclass
class DecisionThresholds:
    """Decision thresholds for evidence verification"""
    accept: float = 0.30
    flag: float = 0.60
    
class DecisionEngine:
    """
    Decision engine that combines AI analysis with blockchain proofs
    to make Accept/Flag/Reject decisions
    """
    
    def __init__(self):
        # Load thresholds from environment or use defaults
        self.thresholds = DecisionThresholds(
            accept=float(os.getenv("DECISION_ACCEPT_THRESHOLD", "0.30")),
            flag=float(os.getenv("DECISION_FLAG_THRESHOLD", "0.60"))
        )
        
        # Weights for risk calculation (must sum to 1.0)
        self.weights = {
            'model_score': 0.40,      # AI model prediction weight
            'phash_distance': 0.35,   # Perceptual hash distance weight  
            'exif_anomaly': 0.25      # EXIF anomaly weight
        }
        
        logger.info(f"Decision engine initialized with thresholds: Accept < {self.thresholds.accept}, Flag < {self.thresholds.flag}")
    
    def calculate_risk(self, model_score: float, phash_distance: int, exif_anomaly_count: int) -> float:
        """
        Calculate overall risk score using weighted combination
        
        Args:
            model_score: AI model score (0.0 to 1.0, higher = more suspicious)
            phash_distance: Perceptual hash distance (0 to 64, higher = more different)
            exif_anomaly_count: Number of EXIF anomalies found
            
        Returns:
            Risk score from 0.0 to 1.0
        """
        try:
            # Normalize inputs to 0-1 range
            normalized_model = max(0.0, min(1.0, model_score))
            normalized_phash = max(0.0, min(1.0, phash_distance / 64.0))
            normalized_exif = max(0.0, min(1.0, exif_anomaly_count / 10.0))  # Assume max 10 anomalies
            
            # Calculate weighted risk score
            risk = (
                self.weights['model_score'] * normalized_model +
                self.weights['phash_distance'] * normalized_phash +
                self.weights['exif_anomaly'] * normalized_exif
            )
            
            return max(0.0, min(1.0, risk))
            
        except Exception as e:
            logger.error(f"Risk calculation failed: {str(e)}")
            return 0.5  # Return medium risk on error
    
    def make_decision(self, ai_analysis) -> Dict[str, Any]:
        """
        Make final decision based on AI analysis
        
        Args:
            ai_analysis: AIAnalysis object with risk score and details
            
        Returns:
            Dictionary with decision and reasons
        """
        try:
            risk_score = ai_analysis.risk
            reasons = []
            
            # Collect specific reasons based on analysis
            if ai_analysis.exif_issues:
                reasons.extend([f"EXIF: {issue}" for issue in ai_analysis.exif_issues[:3]])  # Limit to 3
            
            if ai_analysis.phash_distance > 10:
                reasons.append(f"High perceptual hash distance: {ai_analysis.phash_distance}")
            
            if ai_analysis.model_score > 0.5:
                reasons.append(f"High AI model risk score: {ai_analysis.model_score:.2f}")
            
            # Make decision based on risk score
            if risk_score < self.thresholds.accept:
                decision = "Accept"
                if not reasons:
                    reasons = ["Low risk score", "No significant anomalies detected"]
            elif risk_score <= self.thresholds.flag:
                decision = "Flag"
                if not reasons:
                    reasons = ["Medium risk score", "Requires manual review"]
                else:
                    reasons.append("Requires manual review")
            else:
                decision = "Reject"
                if not reasons:
                    reasons = ["High risk score", "Multiple anomalies detected"]
                else:
                    reasons.append("Multiple anomalies detected")
            
            return {
                'decision': decision,
                'reasons': reasons,
                'risk_score': risk_score,
                'confidence': self._calculate_confidence(risk_score, reasons)
            }
            
        except Exception as e:
            logger.error(f"Decision making failed: {str(e)}")
            return {
                'decision': 'Flag',
                'reasons': [f'Decision error: {str(e)}'],
                'risk_score': 0.5,
                'confidence': 0.0
            }
    
    def _calculate_confidence(self, risk_score: float, reasons: List[str]) -> float:
        """
        Calculate confidence in the decision
        
        Args:
            risk_score: Calculated risk score
            reasons: List of reasons for the decision
            
        Returns:
            Confidence score from 0.0 to 1.0
        """
        try:
            # Base confidence on how far the risk score is from thresholds
            if risk_score < self.thresholds.accept:
                # Accept decision - confidence based on how low the risk is
                confidence = 1.0 - (risk_score / self.thresholds.accept)
            elif risk_score > self.thresholds.flag:
                # Reject decision - confidence based on how high the risk is
                confidence = (risk_score - self.thresholds.flag) / (1.0 - self.thresholds.flag)
            else:
                # Flag decision - lower confidence in middle range
                middle = (self.thresholds.accept + self.thresholds.flag) / 2
                distance_from_middle = abs(risk_score - middle)
                confidence = distance_from_middle / (self.thresholds.flag - self.thresholds.accept) * 0.5
            
            # Adjust confidence based on number of reasons
            reason_factor = min(1.0, len(reasons) / 3.0)  # More reasons = higher confidence
            confidence = confidence * 0.7 + reason_factor * 0.3
            
            return max(0.0, min(1.0, confidence))
            
        except Exception as e:
            logger.error(f"Confidence calculation failed: {str(e)}")
            return 0.5
    
    def get_thresholds(self) -> Dict[str, float]:
        """
        Get current decision thresholds
        
        Returns:
            Dictionary of threshold values
        """
        return {
            'accept_threshold': self.thresholds.accept,
            'flag_threshold': self.thresholds.flag,
            'weights': self.weights.copy()
        }
    
    def update_thresholds(self, accept: float = None, flag: float = None) -> bool:
        """
        Update decision thresholds
        
        Args:
            accept: New accept threshold
            flag: New flag threshold
            
        Returns:
            True if update successful
        """
        try:
            if accept is not None:
                if 0.0 <= accept <= 1.0:
                    self.thresholds.accept = accept
                else:
                    raise ValueError(f"Accept threshold must be between 0.0 and 1.0, got {accept}")
            
            if flag is not None:
                if 0.0 <= flag <= 1.0:
                    self.thresholds.flag = flag
                else:
                    raise ValueError(f"Flag threshold must be between 0.0 and 1.0, got {flag}")
            
            # Ensure accept threshold is less than flag threshold
            if self.thresholds.accept >= self.thresholds.flag:
                raise ValueError(f"Accept threshold ({self.thresholds.accept}) must be less than flag threshold ({self.thresholds.flag})")
            
            logger.info(f"Updated thresholds: Accept < {self.thresholds.accept}, Flag < {self.thresholds.flag}")
            return True
            
        except Exception as e:
            logger.error(f"Threshold update failed: {str(e)}")
            return False
    
    def explain_decision(self, ai_analysis, decision_result: Dict[str, Any]) -> Dict[str, Any]:
        """
        Provide detailed explanation of the decision
        
        Args:
            ai_analysis: AIAnalysis object
            decision_result: Result from make_decision()
            
        Returns:
            Detailed explanation dictionary
        """
        explanation = {
            'decision': decision_result['decision'],
            'risk_score': decision_result['risk_score'],
            'confidence': decision_result['confidence'],
            'thresholds': self.get_thresholds(),
            'analysis_breakdown': {
                'ai_model_score': ai_analysis.model_score,
                'phash_distance': ai_analysis.phash_distance,
                'exif_anomaly_count': len(ai_analysis.exif_issues),
                'weighted_contributions': {
                    'model': self.weights['model_score'] * ai_analysis.model_score,
                    'phash': self.weights['phash_distance'] * (ai_analysis.phash_distance / 64.0),
                    'exif': self.weights['exif_anomaly'] * min(1.0, len(ai_analysis.exif_issues) / 10.0)
                }
            },
            'reasons': decision_result['reasons'],
            'recommendation': self._get_recommendation(decision_result['decision'])
        }
        
        return explanation
    
    def _get_recommendation(self, decision: str) -> str:
        """
        Get recommendation based on decision
        
        Args:
            decision: Accept/Flag/Reject decision
            
        Returns:
            Human-readable recommendation
        """
        recommendations = {
            'Accept': 'Evidence appears authentic and can be used with confidence.',
            'Flag': 'Evidence requires manual review before use. Consider additional verification.',
            'Reject': 'Evidence shows signs of manipulation and should not be used without further investigation.'
        }
        
        return recommendations.get(decision, 'Unknown decision - manual review required.')
    
    def get_decision_statistics(self) -> Dict[str, Any]:
        """
        Get statistics about decision engine configuration
        
        Returns:
            Statistics dictionary
        """
        return {
            'thresholds': self.get_thresholds(),
            'decision_ranges': {
                'accept_range': f'0.00 - {self.thresholds.accept:.2f}',
                'flag_range': f'{self.thresholds.accept:.2f} - {self.thresholds.flag:.2f}',
                'reject_range': f'{self.thresholds.flag:.2f} - 1.00'
            },
            'weight_distribution': self.weights
        }
