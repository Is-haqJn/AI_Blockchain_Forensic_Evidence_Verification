// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title AnchorRegistry
 * @dev Contract for anchoring Merkle roots from Chain A to Chain B
 */
contract AnchorRegistry {
    struct AnchorRecord {
        bytes32 merkleRoot;
        uint64 fromBlock;
        uint64 toBlock;
        uint64 anchoredAt;
        address relayer;
        bool exists;
    }

    // Storage
    mapping(bytes32 => AnchorRecord) public anchors;
    mapping(uint64 => bytes32) public blockRangeToRoot;
    bytes32[] public anchorHistory;

    // Events
    event RootAnchored(
        bytes32 indexed merkleRoot,
        uint64 fromBlock,
        uint64 toBlock,
        uint64 anchoredAt,
        address indexed relayer
    );

    // Errors
    error InvalidMerkleRoot();
    error InvalidBlockRange();
    error RootAlreadyAnchored(bytes32 merkleRoot);
    error BlockRangeOverlap(uint64 fromBlock, uint64 toBlock);

    /**
     * @dev Anchor a Merkle root representing evidence from a block range on Chain A
     * @param merkleRoot The Merkle root of evidence hashes in the block range
     * @param fromBlock Starting block number on Chain A
     * @param toBlock Ending block number on Chain A
     */
    function anchorRoot(
        bytes32 merkleRoot,
        uint64 fromBlock,
        uint64 toBlock
    ) external {
        if (merkleRoot == bytes32(0)) revert InvalidMerkleRoot();
        if (fromBlock > toBlock) revert InvalidBlockRange();
        if (anchors[merkleRoot].exists) revert RootAlreadyAnchored(merkleRoot);

        // Check for block range overlaps (simplified check)
        for (uint64 i = fromBlock; i <= toBlock; i++) {
            if (blockRangeToRoot[i] != bytes32(0)) {
                revert BlockRangeOverlap(fromBlock, toBlock);
            }
        }

        // Store anchor record
        anchors[merkleRoot] = AnchorRecord({
            merkleRoot: merkleRoot,
            fromBlock: fromBlock,
            toBlock: toBlock,
            anchoredAt: uint64(block.timestamp),
            relayer: msg.sender,
            exists: true
        });

        // Mark blocks as used
        for (uint64 i = fromBlock; i <= toBlock; i++) {
            blockRangeToRoot[i] = merkleRoot;
        }

        // Add to history
        anchorHistory.push(merkleRoot);

        emit RootAnchored(merkleRoot, fromBlock, toBlock, uint64(block.timestamp), msg.sender);
    }

    /**
     * @dev Get anchor record by Merkle root
     * @param merkleRoot The Merkle root to look up
     * @return AnchorRecord struct containing anchor details
     */
    function getAnchor(bytes32 merkleRoot) external view returns (AnchorRecord memory) {
        return anchors[merkleRoot];
    }

    /**
     * @dev Check if a Merkle root is anchored
     * @param merkleRoot The Merkle root to check
     * @return True if the root is anchored
     */
    function isAnchored(bytes32 merkleRoot) external view returns (bool) {
        return anchors[merkleRoot].exists;
    }

    /**
     * @dev Get the Merkle root for a specific block
     * @param blockNumber The block number to look up
     * @return The Merkle root that includes this block
     */
    function getRootForBlock(uint64 blockNumber) external view returns (bytes32) {
        return blockRangeToRoot[blockNumber];
    }

    /**
     * @dev Get the total number of anchored roots
     * @return The count of anchored roots
     */
    function getAnchorCount() external view returns (uint256) {
        return anchorHistory.length;
    }

    /**
     * @dev Get anchor history by index
     * @param index The index in the anchor history
     * @return The Merkle root at the given index
     */
    function getAnchorByIndex(uint256 index) external view returns (bytes32) {
        require(index < anchorHistory.length, "Index out of bounds");
        return anchorHistory[index];
    }

    /**
     * @dev Get recent anchors (last N)
     * @param count Number of recent anchors to return
     * @return Array of recent Merkle roots
     */
    function getRecentAnchors(uint256 count) external view returns (bytes32[] memory) {
        uint256 length = anchorHistory.length;
        if (count > length) count = length;
        
        bytes32[] memory recent = new bytes32[](count);
        for (uint256 i = 0; i < count; i++) {
            recent[i] = anchorHistory[length - count + i];
        }
        
        return recent;
    }
}
