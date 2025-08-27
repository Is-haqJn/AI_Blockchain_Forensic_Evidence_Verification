import { expect } from "chai";
import { ethers } from "hardhat";
import { EvidenceRegistry } from "../../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";

describe("EvidenceRegistry", function () {
  let evidenceRegistry: EvidenceRegistry;
  let owner: SignerWithAddress;
  let analyst: SignerWithAddress;
  let custodian: SignerWithAddress;
  let otherUser: SignerWithAddress;

  // Test data
  const testHash = "0x" + "a".repeat(64); // Valid SHA-256 hash
  const testMetaCID = "QmTestCID123456789";
  const invalidHash = "0x" + "0".repeat(63) + "1"; // Invalid length
  const zeroHash = "0x" + "0".repeat(64);

  beforeEach(async function () {
    // Get signers
    [owner, analyst, custodian, otherUser] = await ethers.getSigners();

    // Deploy contract
    const EvidenceRegistryFactory = await ethers.getContractFactory("EvidenceRegistry");
    evidenceRegistry = await EvidenceRegistryFactory.deploy();
    await evidenceRegistry.waitForDeployment();
  });

  describe("Evidence Registration", function () {
    it("Should register new evidence successfully", async function () {
      const tx = await evidenceRegistry.connect(analyst).registerEvidence(testHash, testMetaCID);
      const receipt = await tx.wait();
      const currentTime = await time.latest();

      // Check that evidence exists
      expect(await evidenceRegistry.hasEvidence(testHash)).to.be.true;

      // Get evidence details
      const evidence = await evidenceRegistry.getEvidence(testHash);
      expect(evidence.sha256Hash).to.equal(testHash);
      expect(evidence.metaCID).to.equal(testMetaCID);
      expect(evidence.submitter).to.equal(analyst.address);
      expect(evidence.exists).to.be.true;
      expect(Number(evidence.createdAt)).to.be.closeTo(currentTime, 2);

      // Check event emission
      await expect(tx)
        .to.emit(evidenceRegistry, "EvidenceRegistered")
        .withArgs(testHash, analyst.address, evidence.createdAt);
    });

    it("Should prevent duplicate evidence registration", async function () {
      // Register evidence first time
      await evidenceRegistry.connect(analyst).registerEvidence(testHash, testMetaCID);

      // Try to register same hash again
      await expect(
        evidenceRegistry.connect(custodian).registerEvidence(testHash, "QmDifferentCID")
      ).to.be.revertedWithCustomError(evidenceRegistry, "EvidenceAlreadyExists")
        .withArgs(testHash);
    });

    it("Should reject invalid hash (zero hash)", async function () {
      await expect(
        evidenceRegistry.connect(analyst).registerEvidence(zeroHash, testMetaCID)
      ).to.be.revertedWithCustomError(evidenceRegistry, "InvalidHash");
    });

    it("Should reject empty metadata CID", async function () {
      await expect(
        evidenceRegistry.connect(analyst).registerEvidence(testHash, "")
      ).to.be.revertedWithCustomError(evidenceRegistry, "EmptyMetaCID");
    });

    it("Should allow different users to register different evidence", async function () {
      const hash1 = "0x" + "a".repeat(64);
      const hash2 = "0x" + "b".repeat(64);

      await evidenceRegistry.connect(analyst).registerEvidence(hash1, "QmCID1");
      await evidenceRegistry.connect(custodian).registerEvidence(hash2, "QmCID2");

      expect(await evidenceRegistry.hasEvidence(hash1)).to.be.true;
      expect(await evidenceRegistry.hasEvidence(hash2)).to.be.true;

      const evidence1 = await evidenceRegistry.getEvidence(hash1);
      const evidence2 = await evidenceRegistry.getEvidence(hash2);

      expect(evidence1.submitter).to.equal(analyst.address);
      expect(evidence2.submitter).to.equal(custodian.address);
    });
  });

  describe("Custody Events", function () {
    beforeEach(async function () {
      // Register evidence before testing custody events
      await evidenceRegistry.connect(analyst).registerEvidence(testHash, testMetaCID);
    });

    it("Should add custody event successfully", async function () {
      const eventType = "transfer";
      const notes = "Transferred to forensic lab";

      const tx = await evidenceRegistry.connect(custodian).addCustodyEvent(
        testHash,
        eventType,
        notes
      );
      const receipt = await tx.wait();
      const currentTime = await time.latest();

      // Check event emission
      await expect(tx)
        .to.emit(evidenceRegistry, "CustodyAdded")
        .withArgs(testHash, custodian.address, eventType, currentTime);

      // Check custody trail
      const custodyTrail = await evidenceRegistry.getCustodyTrail(testHash);
      expect(custodyTrail.length).to.equal(1);
      expect(custodyTrail[0].actor).to.equal(custodian.address);
      expect(custodyTrail[0].eventType).to.equal(eventType);
      expect(custodyTrail[0].notes).to.equal(notes);
      expect(Number(custodyTrail[0].timestamp)).to.be.closeTo(currentTime, 2);
    });

    it("Should add multiple custody events in chronological order", async function () {
      // Add first event
      await evidenceRegistry.connect(custodian).addCustodyEvent(
        testHash,
        "transfer",
        "First event"
      );

      // Wait a bit and add second event
      await time.increase(10);
      await evidenceRegistry.connect(analyst).addCustodyEvent(
        testHash,
        "analysis",
        "Second event"
      );

      // Check custody trail order
      const custodyTrail = await evidenceRegistry.getCustodyTrail(testHash);
      expect(custodyTrail.length).to.equal(2);
      expect(custodyTrail[0].eventType).to.equal("transfer");
      expect(custodyTrail[1].eventType).to.equal("analysis");
      expect(Number(custodyTrail[0].timestamp)).to.be.lessThan(
        Number(custodyTrail[1].timestamp)
      );
    });

    it("Should reject custody event for non-existent evidence", async function () {
      const nonExistentHash = "0x" + "c".repeat(64);

      await expect(
        evidenceRegistry.connect(custodian).addCustodyEvent(
          nonExistentHash,
          "transfer",
          "Should fail"
        )
      ).to.be.revertedWithCustomError(evidenceRegistry, "EvidenceNotFound")
        .withArgs(nonExistentHash);
    });

    it("Should reject empty event type", async function () {
      await expect(
        evidenceRegistry.connect(custodian).addCustodyEvent(
          testHash,
          "",
          "Valid notes"
        )
      ).to.be.revertedWithCustomError(evidenceRegistry, "EmptyEventType");
    });

    it("Should allow empty notes", async function () {
      await expect(
        evidenceRegistry.connect(custodian).addCustodyEvent(
          testHash,
          "transfer",
          ""
        )
      ).to.not.be.reverted;

      const custodyTrail = await evidenceRegistry.getCustodyTrail(testHash);
      expect(custodyTrail[0].notes).to.equal("");
    });
  });

  describe("View Functions", function () {
    beforeEach(async function () {
      await evidenceRegistry.connect(analyst).registerEvidence(testHash, testMetaCID);
      await evidenceRegistry.connect(custodian).addCustodyEvent(
        testHash,
        "transfer",
        "Test event"
      );
    });

    it("Should return correct evidence details", async function () {
      const evidence = await evidenceRegistry.getEvidence(testHash);
      
      expect(evidence.sha256Hash).to.equal(testHash);
      expect(evidence.metaCID).to.equal(testMetaCID);
      expect(evidence.submitter).to.equal(analyst.address);
      expect(evidence.exists).to.be.true;
    });

    it("Should return custody trail length", async function () {
      const length = await evidenceRegistry.getCustodyTrailLength(testHash);
      expect(length).to.equal(1);

      // Add another event
      await evidenceRegistry.connect(analyst).addCustodyEvent(
        testHash,
        "analysis",
        "Second event"
      );

      const newLength = await evidenceRegistry.getCustodyTrailLength(testHash);
      expect(newLength).to.equal(2);
    });

    it("Should check evidence existence correctly", async function () {
      expect(await evidenceRegistry.hasEvidence(testHash)).to.be.true;
      
      const nonExistentHash = "0x" + "d".repeat(64);
      expect(await evidenceRegistry.hasEvidence(nonExistentHash)).to.be.false;
    });

    it("Should revert when getting non-existent evidence", async function () {
      const nonExistentHash = "0x" + "e".repeat(64);

      await expect(
        evidenceRegistry.getEvidence(nonExistentHash)
      ).to.be.revertedWithCustomError(evidenceRegistry, "EvidenceNotFound")
        .withArgs(nonExistentHash);
    });

    it("Should revert when getting custody trail for non-existent evidence", async function () {
      const nonExistentHash = "0x" + "f".repeat(64);

      await expect(
        evidenceRegistry.getCustodyTrail(nonExistentHash)
      ).to.be.revertedWithCustomError(evidenceRegistry, "EvidenceNotFound")
        .withArgs(nonExistentHash);
    });
  });

  describe("Edge Cases", function () {
    it("Should handle maximum length metadata CID", async function () {
      // IPFS CIDs can be quite long
      const longCID = "Qm" + "a".repeat(100);
      
      await expect(
        evidenceRegistry.connect(analyst).registerEvidence(testHash, longCID)
      ).to.not.be.reverted;

      const evidence = await evidenceRegistry.getEvidence(testHash);
      expect(evidence.metaCID).to.equal(longCID);
    });

    it("Should handle maximum length event notes", async function () {
      await evidenceRegistry.connect(analyst).registerEvidence(testHash, testMetaCID);
      
      const longNotes = "a".repeat(1000);
      
      await expect(
        evidenceRegistry.connect(custodian).addCustodyEvent(
          testHash,
          "transfer",
          longNotes
        )
      ).to.not.be.reverted;

      const custodyTrail = await evidenceRegistry.getCustodyTrail(testHash);
      expect(custodyTrail[0].notes).to.equal(longNotes);
    });

    it("Should handle many custody events", async function () {
      await evidenceRegistry.connect(analyst).registerEvidence(testHash, testMetaCID);
      
      // Add 10 custody events
      for (let i = 0; i < 10; i++) {
        await evidenceRegistry.connect(custodian).addCustodyEvent(
          testHash,
          `event${i}`,
          `Notes for event ${i}`
        );
      }

      const custodyTrail = await evidenceRegistry.getCustodyTrail(testHash);
      expect(custodyTrail.length).to.equal(10);

      // Verify all events are in order
      for (let i = 0; i < 10; i++) {
        expect(custodyTrail[i].eventType).to.equal(`event${i}`);
        expect(custodyTrail[i].notes).to.equal(`Notes for event ${i}`);
      }
    });
  });
});
