import { ethers } from "hardhat";
import { MerkleTree } from "merkletreejs";
import { keccak256 } from "ethers";
import { readFileSync } from "fs";
import path from "path";

interface RelayerConfig {
  anchorInterval: number;
  confirmationBlocks: number;
  maxRetries: number;
}

interface EvidenceEvent {
  sha256Hash: string;
  txHash: string;
  blockNumber: number;
}

class CrossChainRelayer {
  private config: RelayerConfig;
  private evidenceRegistryAddress: string;
  private anchorRegistryAddress: string;
  private chainAProvider: ethers.JsonRpcProvider;
  private chainBProvider: ethers.JsonRpcProvider;
  private lastProcessedBlock: number = 0;
  private isRunning: boolean = false;

  constructor() {
    this.config = {
      anchorInterval: parseInt(process.env.ANCHOR_INTERVAL || "300") * 1000, // Convert to ms
      confirmationBlocks: parseInt(process.env.CONFIRMATION_BLOCKS || "5"),
      maxRetries: parseInt(process.env.MAX_RETRIES || "3"),
    };

    // Load deployed contract addresses
    const addressesPath = path.join(process.cwd(), "addresses.json");
    const addresses = JSON.parse(readFileSync(addressesPath, "utf8"));
    
    this.evidenceRegistryAddress = addresses.chainA.evidenceRegistry;
    this.anchorRegistryAddress = addresses.chainB.anchorRegistry;

    // Initialize providers
    this.chainAProvider = new ethers.JsonRpcProvider(
      process.env.CHAIN_A_RPC || "http://localhost:8545"
    );
    this.chainBProvider = new ethers.JsonRpcProvider(
      process.env.CHAIN_B_RPC || "http://localhost:8546"
    );
  }

  async start() {
    console.log("🔗 Starting Cross-Chain Relayer...");
    console.log(`⚙️  Configuration:`, this.config);
    console.log(`📍 EvidenceRegistry: ${this.evidenceRegistryAddress}`);
    console.log(`⚓ AnchorRegistry: ${this.anchorRegistryAddress}`);

    this.isRunning = true;
    
    // Get initial block number
    this.lastProcessedBlock = await this.chainAProvider.getBlockNumber() - this.config.confirmationBlocks;
    console.log(`🏁 Starting from block: ${this.lastProcessedBlock}`);

    // Start the relay loop
    this.relayLoop();
  }

  async stop() {
    console.log("🛑 Stopping relayer...");
    this.isRunning = false;
  }

  private async relayLoop() {
    while (this.isRunning) {
      try {
        await this.processEvidenceEvents();
        await this.sleep(this.config.anchorInterval);
      } catch (error) {
        console.error("❌ Relay loop error:", error);
        await this.sleep(5000); // Wait 5 seconds before retry
      }
    }
  }

  private async processEvidenceEvents() {
    const currentBlock = await this.chainAProvider.getBlockNumber();
    const toBlock = currentBlock - this.config.confirmationBlocks;

    if (toBlock <= this.lastProcessedBlock) {
      console.log(`⏳ Waiting for confirmations... (current: ${currentBlock}, processing: ${toBlock})`);
      return;
    }

    const fromBlock = this.lastProcessedBlock + 1;
    console.log(`🔍 Processing blocks ${fromBlock} to ${toBlock}...`);

    // Get EvidenceRegistry contract
    const evidenceRegistry = await ethers.getContractAt(
      "EvidenceRegistry",
      this.evidenceRegistryAddress,
      this.chainAProvider
    );

    // Get EvidenceRegistered events
    const filter = evidenceRegistry.filters.EvidenceRegistered();
    const events = await evidenceRegistry.queryFilter(filter, fromBlock, toBlock);

    if (events.length === 0) {
      console.log(`📭 No evidence events found in blocks ${fromBlock}-${toBlock}`);
      this.lastProcessedBlock = toBlock;
      return;
    }

    console.log(`📬 Found ${events.length} evidence events`);

    // Build evidence data for Merkle tree
    const evidenceData: EvidenceEvent[] = [];
    
    for (const event of events) {
      const receipt = await this.chainAProvider.getTransactionReceipt(event.transactionHash);
      if (receipt) {
        evidenceData.push({
          sha256Hash: event.args![0], // sha256Hash
          txHash: event.transactionHash,
          blockNumber: receipt.blockNumber,
        });
      }
    }

    if (evidenceData.length > 0) {
      await this.anchorEvidenceData(evidenceData, fromBlock, toBlock);
    }

    this.lastProcessedBlock = toBlock;
  }

  private async anchorEvidenceData(evidenceData: EvidenceEvent[], fromBlock: number, toBlock: number) {
    try {
      // Build Merkle tree
      const leaves = evidenceData.map(data => 
        keccak256(
          ethers.solidityPacked(
            ["bytes32", "bytes32", "uint256"],
            [data.sha256Hash, data.txHash, data.blockNumber]
          )
        )
      );

      const merkleTree = new MerkleTree(leaves, keccak256, { sortPairs: true });
      const merkleRoot = merkleTree.getHexRoot();

      console.log(`🌳 Built Merkle tree with ${leaves.length} leaves`);
      console.log(`🌿 Merkle root: ${merkleRoot}`);

      // Anchor to Chain B
      const wallet = new ethers.Wallet(
        process.env.CHAIN_B_PRIVATE_KEY!,
        this.chainBProvider
      );

      const anchorRegistry = await ethers.getContractAt(
        "AnchorRegistry",
        this.anchorRegistryAddress,
        wallet
      );

      console.log(`⚓ Anchoring root to Chain B...`);
      const tx = await anchorRegistry.anchorRoot(merkleRoot, fromBlock, toBlock);
      const receipt = await tx.wait();

      const anchorData = {
        fromBlock,
        toBlock,
        merkleRoot,
        anchorTx: receipt!.hash,
        evidenceCount: evidenceData.length,
        timestamp: new Date().toISOString(),
      };

      console.log(`✅ Anchor completed:`, JSON.stringify(anchorData, null, 2));

    } catch (error) {
      console.error(`❌ Failed to anchor evidence data:`, error);
      // TODO: Implement retry logic with exponential backoff
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

async function main() {
  const relayer = new CrossChainRelayer();

  // Handle graceful shutdown
  process.on("SIGINT", async () => {
    console.log("\n🛑 Received SIGINT, shutting down gracefully...");
    await relayer.stop();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    console.log("\n🛑 Received SIGTERM, shutting down gracefully...");
    await relayer.stop();
    process.exit(0);
  });

  await relayer.start();
}

// Only run if this script is executed directly
if (require.main === module) {
  main().catch((error) => {
    console.error("❌ Relayer failed:", error);
    process.exitCode = 1;
  });
}
