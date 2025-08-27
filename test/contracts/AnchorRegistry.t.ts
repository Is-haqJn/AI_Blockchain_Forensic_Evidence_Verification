import { expect } from "chai";
import { ethers } from "hardhat";
import { AnchorRegistry } from "../../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";

describe("AnchorRegistry", function () {
  let anchorRegistry: AnchorRegistry;
  let owner: SignerWithAddress;
  let relayer: SignerWithAddress;
  let otherUser: SignerWithAddress;

  // Test data
  const testRoot = "0x" + "a".repeat(64); // Valid Merkle root
  const testRoot2 = "0x" + "b".repeat(64);
  const zeroRoot = "0x" + "0".repeat(64);
  const fromBlock = 100;
  const toBlock = 200;

  beforeEach(async function () {
    // Get signers
    [owner, relayer, otherUser] = await ethers.getSigners();

    // Deploy contract
    const AnchorRegistryFactory = await ethers.getContractFactory("AnchorRegistry");
    anchorRegistry = await AnchorRegistryFactory.deploy();
    await anchorRegistry.waitForDeployment();
  });

  describe("Anchor Root", function () {
    it("Should anchor root successfully", async function () {
      const tx = await anchorRegistry.connect(relayer).anchorRoot(
        testRoot,
        fromBlock,
        toBlock
      );
      const receipt = await tx.wait();
      const currentTime = await time.latest();

      // Check event emission
      await expect(tx)
        .to.emit(anchorRegistry, "RootAnchored")
        .withArgs(testRoot, fromBlock, toBlock, currentTime, relayer.address);

      // Check anchor record
      const anchor = await anchorRegistry.getAnchor(testRoot);
      expect(anchor.merkleRoot).to.equal(testRoot);
      expect(anchor.fromBlock).to.equal(fromBlock);
      expect(anchor.toBlock).to.equal(toBlock);
      expect(anchor.relayer).to.equal(relayer.address);
      expect(anchor.exists).to.be.true;
      expect(Number(anchor.anchoredAt)).to.be.closeTo(currentTime, 2);

      // Check anchor status
      expect(await anchorRegistry.isAnchored(testRoot)).to.be.true;
    });

    it("Should prevent duplicate root anchoring", async function () {
      // Anchor root first time
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, fromBlock, toBlock);

      // Try to anchor same root again
      await expect(
        anchorRegistry.connect(otherUser).anchorRoot(testRoot, fromBlock + 300, toBlock + 300)
      ).to.be.revertedWithCustomError(anchorRegistry, "RootAlreadyAnchored")
        .withArgs(testRoot);
    });

    it("Should reject zero Merkle root", async function () {
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(zeroRoot, fromBlock, toBlock)
      ).to.be.revertedWithCustomError(anchorRegistry, "InvalidMerkleRoot");
    });

    it("Should reject invalid block range (fromBlock > toBlock)", async function () {
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot, toBlock, fromBlock)
      ).to.be.revertedWithCustomError(anchorRegistry, "InvalidBlockRange");
    });

    it("Should reject overlapping block ranges", async function () {
      // Anchor first root
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, 100, 200);

      // Try to anchor with overlapping range
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot2, 150, 250)
      ).to.be.revertedWithCustomError(anchorRegistry, "BlockRangeOverlap")
        .withArgs(150, 250);
    });

    it("Should allow non-overlapping block ranges", async function () {
      // Anchor first root
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, 100, 200);

      // Anchor second root with non-overlapping range
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot2, 201, 300)
      ).to.not.be.reverted;

      expect(await anchorRegistry.isAnchored(testRoot)).to.be.true;
      expect(await anchorRegistry.isAnchored(testRoot2)).to.be.true;
    });

    it("Should allow same fromBlock and toBlock", async function () {
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot, 100, 100)
      ).to.not.be.reverted;

      const anchor = await anchorRegistry.getAnchor(testRoot);
      expect(anchor.fromBlock).to.equal(100);
      expect(anchor.toBlock).to.equal(100);
    });
  });

  describe("Block Range Tracking", function () {
    beforeEach(async function () {
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, 100, 105);
    });

    it("Should track block range to root mapping", async function () {
      for (let block = 100; block <= 105; block++) {
        const root = await anchorRegistry.getRootForBlock(block);
        expect(root).to.equal(testRoot);
      }

      // Check blocks outside range
      expect(await anchorRegistry.getRootForBlock(99)).to.equal(ethers.ZeroHash);
      expect(await anchorRegistry.getRootForBlock(106)).to.equal(ethers.ZeroHash);
    });

    it("Should prevent anchoring overlapping ranges", async function () {
      // Try to anchor overlapping at the start
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot2, 99, 100)
      ).to.be.revertedWithCustomError(anchorRegistry, "BlockRangeOverlap");

      // Try to anchor overlapping at the end
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot2, 105, 110)
      ).to.be.revertedWithCustomError(anchorRegistry, "BlockRangeOverlap");

      // Try to anchor completely inside
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot2, 102, 103)
      ).to.be.revertedWithCustomError(anchorRegistry, "BlockRangeOverlap");

      // Try to anchor completely encompassing
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot2, 99, 110)
      ).to.be.revertedWithCustomError(anchorRegistry, "BlockRangeOverlap");
    });
  });

  describe("Anchor History", function () {
    it("Should track anchor history in order", async function () {
      const roots = [
        "0x" + "a".repeat(64),
        "0x" + "b".repeat(64),
        "0x" + "c".repeat(64)
      ];

      // Anchor multiple roots
      for (let i = 0; i < roots.length; i++) {
        await anchorRegistry.connect(relayer).anchorRoot(
          roots[i],
          i * 100,
          i * 100 + 50
        );
      }

      // Check anchor count
      const count = await anchorRegistry.getAnchorCount();
      expect(count).to.equal(roots.length);

      // Check anchor history order
      for (let i = 0; i < roots.length; i++) {
        const historicalRoot = await anchorRegistry.getAnchorByIndex(i);
        expect(historicalRoot).to.equal(roots[i]);
      }
    });

    it("Should get recent anchors correctly", async function () {
      const roots = [
        "0x" + "a".repeat(64),
        "0x" + "b".repeat(64),
        "0x" + "c".repeat(64),
        "0x" + "d".repeat(64),
        "0x" + "e".repeat(64)
      ];

      // Anchor multiple roots
      for (let i = 0; i < roots.length; i++) {
        await anchorRegistry.connect(relayer).anchorRoot(
          roots[i],
          i * 100,
          i * 100 + 50
        );
      }

      // Get recent 3 anchors
      const recent3 = await anchorRegistry.getRecentAnchors(3);
      expect(recent3.length).to.equal(3);
      expect(recent3[0]).to.equal(roots[2]); // 3rd from end
      expect(recent3[1]).to.equal(roots[3]); // 2nd from end
      expect(recent3[2]).to.equal(roots[4]); // last

      // Get more anchors than exist
      const recentAll = await anchorRegistry.getRecentAnchors(10);
      expect(recentAll.length).to.equal(roots.length);
      
      // Should return all in correct order
      for (let i = 0; i < roots.length; i++) {
        expect(recentAll[i]).to.equal(roots[i]);
      }
    });

    it("Should handle empty anchor history", async function () {
      expect(await anchorRegistry.getAnchorCount()).to.equal(0);
      
      const recent = await anchorRegistry.getRecentAnchors(5);
      expect(recent.length).to.equal(0);
    });

    it("Should revert when accessing anchor by invalid index", async function () {
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, fromBlock, toBlock);

      // Valid index
      await expect(anchorRegistry.getAnchorByIndex(0)).to.not.be.reverted;

      // Invalid index
      await expect(anchorRegistry.getAnchorByIndex(1))
        .to.be.revertedWith("Index out of bounds");
    });
  });

  describe("View Functions", function () {
    beforeEach(async function () {
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, fromBlock, toBlock);
    });

    it("Should return correct anchor details", async function () {
      const anchor = await anchorRegistry.getAnchor(testRoot);
      
      expect(anchor.merkleRoot).to.equal(testRoot);
      expect(anchor.fromBlock).to.equal(fromBlock);
      expect(anchor.toBlock).to.equal(toBlock);
      expect(anchor.relayer).to.equal(relayer.address);
      expect(anchor.exists).to.be.true;
    });

    it("Should return empty anchor for non-existent root", async function () {
      const nonExistentRoot = "0x" + "f".repeat(64);
      const anchor = await anchorRegistry.getAnchor(nonExistentRoot);
      
      expect(anchor.merkleRoot).to.equal(ethers.ZeroHash);
      expect(anchor.fromBlock).to.equal(0);
      expect(anchor.toBlock).to.equal(0);
      expect(anchor.relayer).to.equal(ethers.ZeroAddress);
      expect(anchor.exists).to.be.false;
    });

    it("Should check anchor existence correctly", async function () {
      expect(await anchorRegistry.isAnchored(testRoot)).to.be.true;
      
      const nonExistentRoot = "0x" + "f".repeat(64);
      expect(await anchorRegistry.isAnchored(nonExistentRoot)).to.be.false;
    });
  });

  describe("Multiple Relayers", function () {
    it("Should allow different relayers to anchor different roots", async function () {
      await anchorRegistry.connect(relayer).anchorRoot(testRoot, 100, 200);
      await anchorRegistry.connect(otherUser).anchorRoot(testRoot2, 300, 400);

      const anchor1 = await anchorRegistry.getAnchor(testRoot);
      const anchor2 = await anchorRegistry.getAnchor(testRoot2);

      expect(anchor1.relayer).to.equal(relayer.address);
      expect(anchor2.relayer).to.equal(otherUser.address);
      expect(anchor1.exists).to.be.true;
      expect(anchor2.exists).to.be.true;
    });
  });

  describe("Edge Cases", function () {
    it("Should handle large block numbers", async function () {
      const largeFromBlock = 999999999;
      const largeToBlock = 1000000000;

      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot, largeFromBlock, largeToBlock)
      ).to.not.be.reverted;

      const anchor = await anchorRegistry.getAnchor(testRoot);
      expect(anchor.fromBlock).to.equal(largeFromBlock);
      expect(anchor.toBlock).to.equal(largeToBlock);
    });

    it("Should handle maximum block range", async function () {
      const maxFromBlock = 0;
      const maxToBlock = 1000;

      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot, maxFromBlock, maxToBlock)
      ).to.not.be.reverted;

      // Check all blocks in range are mapped
      expect(await anchorRegistry.getRootForBlock(0)).to.equal(testRoot);
      expect(await anchorRegistry.getRootForBlock(500)).to.equal(testRoot);
      expect(await anchorRegistry.getRootForBlock(1000)).to.equal(testRoot);
    });

    it("Should handle anchoring at block 0", async function () {
      await expect(
        anchorRegistry.connect(relayer).anchorRoot(testRoot, 0, 0)
      ).to.not.be.reverted;

      expect(await anchorRegistry.getRootForBlock(0)).to.equal(testRoot);
    });
  });
});
