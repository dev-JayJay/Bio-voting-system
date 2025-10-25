const fs = require("fs");
const path = require("path");
const db = require("./db.json");

const dbPath = path.join(__dirname, "db.json");

function euclideanDistance(a, b) {
  if (a.length !== b.length) return Infinity;
  return Math.sqrt(a.reduce((sum, val, i) => sum + (val - b[i]) ** 2, 0));
}

const MATCH_THRESHOLD = 0.6;

const userModel = {
  async addUser(admissionNumber, name, descriptor) {
    let db = [];

    // Load existing data safely
    if (fs.existsSync(dbPath)) {
      try {
        const rawData = fs.readFileSync(dbPath);
        db = JSON.parse(rawData);
      } catch (err) {
        console.error("Failed to read db.json:", err);
      }
    }

    // Push new user
    db.push({ admissionNumber, name, descriptor });

    // Save updated db
    fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
  },

  async getAllUsers() {
    if (!fs.existsSync(dbPath)) return [];

    const rawData = fs.readFileSync(dbPath);
    return JSON.parse(rawData);
  },

  async registerVoteByFace(name, admissionNumber, descriptor, candidate) {
    const users = await this.getAllUsers();

    const matchedUser = users.find((user) => {
      return euclideanDistance(user.descriptor, descriptor) < MATCH_THRESHOLD;
    });

    if (matchedUser) {
      if (matchedUser.vote) {
        return { status: "alreadyVoted", name: matchedUser.name };
      } else {
        matchedUser.vote = candidate;
        fs.writeFileSync(dbPath, JSON.stringify(users, null, 2));
        return { status: "voteRegistered", name: matchedUser.name };
      }
    }

    // New face, register and vote
    users.push({
      admissionNumber,
      name,
      descriptor,
      vote: candidate,
    });

    fs.writeFileSync(dbPath, JSON.stringify(users, null, 2));
    return { status: "newVoter", name };
  },

  async isFaceAlreadyRegistered(newDescriptor) {
    const users = await this.getAllUsers();
    return users.some((user) => {
      return (
        euclideanDistance(user.descriptor, newDescriptor) < MATCH_THRESHOLD
      );
    });
  },

  async addFingerprint(admissionNumber, credentialId, publicKey) {
    const users = await this.getAllUsers();
    const user = users.find((u) => u.admissionNumber === admissionNumber);

    if (user) {
      user.credentialId = credentialId;
      user.publicKey = publicKey;
      fs.writeFileSync(dbPath, JSON.stringify(users, null, 2));
    }
  },

  async findByFingerprintId(credentialId) {
    const users = await this.getAllUsers();
    return users.find((u) => u.credentialId === credentialId);
  },
};

module.exports = userModel;
