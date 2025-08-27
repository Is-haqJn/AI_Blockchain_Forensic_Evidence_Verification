// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title EvidenceRegistry
 * @dev Contract for registering digital evidence and custody events on Chain A
 */
contract EvidenceRegistry {
    struct Evidence {
        bytes32 sha256Hash;
        string metaCID;
        address submitter;
        uint64 createdAt;
        bool exists;
    }

    struct CustodyEvent {
        address actor;
        string eventType;
        string notes;
        uint64 timestamp;
    }

    // Storage
    mapping(bytes32 => Evidence) public evidence;
    mapping(bytes32 => CustodyEvent[]) public custodyTrail;
    mapping(bytes32 => bool) public evidenceExists;

    // Events
    event EvidenceRegistered(
        bytes32 indexed sha256Hash,
        address indexed submitter,
        uint64 createdAt
    );

    event CustodyAdded(
        bytes32 indexed sha256Hash,
        address indexed actor,
        string eventType,
        uint64 timestamp
    );

    // Errors
    error EvidenceAlreadyExists(bytes32 sha256Hash);
    error EvidenceNotFound(bytes32 sha256Hash);
    error InvalidHash();
    error EmptyMetaCID();
    error EmptyEventType();

    /**
     * @dev Register new evidence with its hash and metadata CID
     * @param sha256Hash The SHA-256 hash of the evidence file
     * @param metaCID The IPFS CID of the metadata JSON
     */
    function registerEvidence(bytes32 sha256Hash, string calldata metaCID) external {
        if (sha256Hash == bytes32(0)) revert InvalidHash();
        if (bytes(metaCID).length == 0) revert EmptyMetaCID();
        if (evidenceExists[sha256Hash]) revert EvidenceAlreadyExists(sha256Hash);

        evidence[sha256Hash] = Evidence({
            sha256Hash: sha256Hash,
            metaCID: metaCID,
            submitter: msg.sender,
            createdAt: uint64(block.timestamp),
            exists: true
        });

        evidenceExists[sha256Hash] = true;

        emit EvidenceRegistered(sha256Hash, msg.sender, uint64(block.timestamp));
    }

    /**
     * @dev Add a custody event to existing evidence
     * @param sha256Hash The SHA-256 hash of the evidence
     * @param eventType The type of custody event (e.g., "transfer", "analysis")
     * @param notes Additional notes about the custody event
     */
    function addCustodyEvent(
        bytes32 sha256Hash,
        string calldata eventType,
        string calldata notes
    ) external {
        if (!evidenceExists[sha256Hash]) revert EvidenceNotFound(sha256Hash);
        if (bytes(eventType).length == 0) revert EmptyEventType();

        CustodyEvent memory newEvent = CustodyEvent({
            actor: msg.sender,
            eventType: eventType,
            notes: notes,
            timestamp: uint64(block.timestamp)
        });

        custodyTrail[sha256Hash].push(newEvent);

        emit CustodyAdded(sha256Hash, msg.sender, eventType, uint64(block.timestamp));
    }

    /**
     * @dev Get evidence details
     * @param sha256Hash The SHA-256 hash of the evidence
     * @return Evidence struct containing all evidence details
     */
    function getEvidence(bytes32 sha256Hash) external view returns (Evidence memory) {
        if (!evidenceExists[sha256Hash]) revert EvidenceNotFound(sha256Hash);
        return evidence[sha256Hash];
    }

    /**
     * @dev Get custody trail for evidence
     * @param sha256Hash The SHA-256 hash of the evidence
     * @return Array of custody events
     */
    function getCustodyTrail(bytes32 sha256Hash) external view returns (CustodyEvent[] memory) {
        if (!evidenceExists[sha256Hash]) revert EvidenceNotFound(sha256Hash);
        return custodyTrail[sha256Hash];
    }

    /**
     * @dev Get custody trail length for evidence
     * @param sha256Hash The SHA-256 hash of the evidence
     * @return Length of custody trail
     */
    function getCustodyTrailLength(bytes32 sha256Hash) external view returns (uint256) {
        if (!evidenceExists[sha256Hash]) revert EvidenceNotFound(sha256Hash);
        return custodyTrail[sha256Hash].length;
    }

    /**
     * @dev Check if evidence exists
     * @param sha256Hash The SHA-256 hash of the evidence
     * @return True if evidence exists
     */
    function hasEvidence(bytes32 sha256Hash) external view returns (bool) {
        return evidenceExists[sha256Hash];
    }
}
