import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import "dotenv/config";

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.19",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    chainA: {
      url: process.env.CHAIN_A_RPC || "http://localhost:8545",
      accounts: process.env.CHAIN_A_PRIVATE_KEY ? [process.env.CHAIN_A_PRIVATE_KEY] : [],
      chainId: 31337,
    },
    chainB: {
      url: process.env.CHAIN_B_RPC || "http://localhost:8546",
      accounts: process.env.CHAIN_B_PRIVATE_KEY ? [process.env.CHAIN_B_PRIVATE_KEY] : [],
      chainId: 31338,
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS !== undefined,
    currency: "USD",
  },
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY,
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  typechain: {
    outDir: "typechain-types",
    target: "ethers-v6",
  },
};

export default config;
