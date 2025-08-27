import { ethers } from "hardhat";
import { writeFileSync } from "fs";
import path from "path";

async function main() {
  console.log("🚀 Starting contract deployment...");

  // Deploy to Chain A (EvidenceRegistry)
  console.log("\n📋 Deploying EvidenceRegistry to Chain A...");
  await hre.changeNetwork("chainA");
  
  const EvidenceRegistry = await ethers.getContractFactory("EvidenceRegistry");
  const evidenceRegistry = await EvidenceRegistry.deploy();
  await evidenceRegistry.waitForDeployment();
  
  const evidenceRegistryAddress = await evidenceRegistry.getAddress();
  console.log(`✅ EvidenceRegistry deployed to Chain A: ${evidenceRegistryAddress}`);

  // Deploy to Chain B (AnchorRegistry)
  console.log("\n⚓ Deploying AnchorRegistry to Chain B...");
  await hre.changeNetwork("chainB");
  
  const AnchorRegistry = await ethers.getContractFactory("AnchorRegistry");
  const anchorRegistry = await AnchorRegistry.deploy();
  await anchorRegistry.waitForDeployment();
  
  const anchorRegistryAddress = await anchorRegistry.getAddress();
  console.log(`✅ AnchorRegistry deployed to Chain B: ${anchorRegistryAddress}`);

  // Save addresses to file
  const addresses = {
    chainA: {
      network: "chainA",
      rpc: process.env.CHAIN_A_RPC || "http://localhost:8545",
      evidenceRegistry: evidenceRegistryAddress,
    },
    chainB: {
      network: "chainB", 
      rpc: process.env.CHAIN_B_RPC || "http://localhost:8546",
      anchorRegistry: anchorRegistryAddress,
    },
    deployedAt: new Date().toISOString(),
  };

  const addressesPath = path.join(process.cwd(), "addresses.json");
  writeFileSync(addressesPath, JSON.stringify(addresses, null, 2));
  console.log(`\n💾 Contract addresses saved to: ${addressesPath}`);

  // Verify deployments
  console.log("\n🔍 Verifying deployments...");
  
  await hre.changeNetwork("chainA");
  const evidenceRegistryCode = await ethers.provider.getCode(evidenceRegistryAddress);
  console.log(`EvidenceRegistry code length: ${evidenceRegistryCode.length} bytes`);
  
  await hre.changeNetwork("chainB");
  const anchorRegistryCode = await ethers.provider.getCode(anchorRegistryAddress);
  console.log(`AnchorRegistry code length: ${anchorRegistryCode.length} bytes`);

  console.log("\n🎉 Deployment completed successfully!");
  console.log("\n📝 Next steps:");
  console.log("1. Update your .env file with the deployed addresses");
  console.log("2. Start the relayer service: npm run relayer");
  console.log("3. Start the API services with docker-compose");
}

// We recommend this pattern to be able to use async/await everywhere
// and properly handle errors.
main().catch((error) => {
  console.error("❌ Deployment failed:", error);
  process.exitCode = 1;
});

// Add network switching capability
declare global {
  var hre: any;
}

global.hre = require("hardhat");
