-- Evidence Database Initialization Script
-- Creates tables for the Evidence Verification System

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table for authentication
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'analyst',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE
);

-- Evidence table for tracking registered evidence
CREATE TABLE IF NOT EXISTS evidence (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sha256_hash VARCHAR(64) UNIQUE NOT NULL,
    filename VARCHAR(255),
    mime_type VARCHAR(100),
    file_size BIGINT,
    metadata JSONB,
    chain_a_tx_hash VARCHAR(66),
    chain_a_block_number BIGINT,
    registered_by UUID REFERENCES users(id),
    registered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT valid_sha256 CHECK (LENGTH(sha256_hash) = 64)
);

-- Custody events table
CREATE TABLE IF NOT EXISTS custody_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    evidence_id UUID REFERENCES evidence(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    notes TEXT,
    actor_id UUID REFERENCES users(id),
    chain_a_tx_hash VARCHAR(66),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Verification reports table
CREATE TABLE IF NOT EXISTS verification_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    report_id VARCHAR(32) UNIQUE NOT NULL,
    evidence_id UUID REFERENCES evidence(id),
    decision VARCHAR(10) NOT NULL CHECK (decision IN ('Accept', 'Flag', 'Reject')),
    risk_score DECIMAL(5,4) NOT NULL CHECK (risk_score >= 0 AND risk_score <= 1),
    ai_analysis JSONB NOT NULL,
    chain_a_info JSONB,
    chain_b_info JSONB,
    reasons TEXT[],
    thresholds JSONB,
    verified_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Anchor records table (for tracking cross-chain anchoring)
CREATE TABLE IF NOT EXISTS anchor_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    merkle_root VARCHAR(66) NOT NULL,
    from_block BIGINT NOT NULL,
    to_block BIGINT NOT NULL,
    chain_a_evidence_count INTEGER NOT NULL,
    chain_b_tx_hash VARCHAR(66),
    chain_b_block_number BIGINT,
    anchored_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_evidence_sha256 ON evidence(sha256_hash);
CREATE INDEX IF NOT EXISTS idx_evidence_registered_at ON evidence(registered_at);
CREATE INDEX IF NOT EXISTS idx_custody_events_evidence_id ON custody_events(evidence_id);
CREATE INDEX IF NOT EXISTS idx_custody_events_created_at ON custody_events(created_at);
CREATE INDEX IF NOT EXISTS idx_verification_reports_report_id ON verification_reports(report_id);
CREATE INDEX IF NOT EXISTS idx_verification_reports_evidence_id ON verification_reports(evidence_id);
CREATE INDEX IF NOT EXISTS idx_verification_reports_created_at ON verification_reports(created_at);
CREATE INDEX IF NOT EXISTS idx_anchor_records_from_to_block ON anchor_records(from_block, to_block);

-- Insert default users (for MVP)
INSERT INTO users (username, password_hash, role) VALUES 
    ('analyst', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'analyst'),
    ('admin', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'admin'),
    ('custodian', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'custodian')
ON CONFLICT (username) DO NOTHING;

-- Create a view for evidence with latest custody event
CREATE OR REPLACE VIEW evidence_with_latest_custody AS
SELECT 
    e.*,
    ce.event_type as latest_custody_event,
    ce.created_at as latest_custody_at,
    u.username as latest_custody_actor
FROM evidence e
LEFT JOIN custody_events ce ON e.id = ce.evidence_id
LEFT JOIN users u ON ce.actor_id = u.id
WHERE ce.id = (
    SELECT id 
    FROM custody_events ce2 
    WHERE ce2.evidence_id = e.id 
    ORDER BY ce2.created_at DESC 
    LIMIT 1
) OR ce.id IS NULL;

-- Create a function to get evidence custody trail
CREATE OR REPLACE FUNCTION get_custody_trail(evidence_sha256 VARCHAR(64))
RETURNS TABLE (
    event_type VARCHAR(50),
    notes TEXT,
    actor_username VARCHAR(50),
    chain_tx_hash VARCHAR(66),
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        ce.event_type,
        ce.notes,
        u.username,
        ce.chain_a_tx_hash,
        ce.created_at
    FROM evidence e
    JOIN custody_events ce ON e.id = ce.evidence_id
    LEFT JOIN users u ON ce.actor_id = u.id
    WHERE e.sha256_hash = evidence_sha256
    ORDER BY ce.created_at ASC;
END;
$$ LANGUAGE plpgsql;

-- Create a function to get verification statistics
CREATE OR REPLACE FUNCTION get_verification_stats()
RETURNS TABLE (
    total_verifications BIGINT,
    accepted_count BIGINT,
    flagged_count BIGINT,
    rejected_count BIGINT,
    avg_risk_score DECIMAL(5,4),
    last_verification TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COUNT(*) as total_verifications,
        COUNT(*) FILTER (WHERE decision = 'Accept') as accepted_count,
        COUNT(*) FILTER (WHERE decision = 'Flag') as flagged_count,
        COUNT(*) FILTER (WHERE decision = 'Reject') as rejected_count,
        AVG(risk_score) as avg_risk_score,
        MAX(created_at) as last_verification
    FROM verification_reports;
END;
$$ LANGUAGE plpgsql;

-- Grant permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO evidence_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO evidence_user;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO evidence_user;
