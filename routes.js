const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const userModel = require("./model");

let challenges = {};

function generateChallenge() {
  return crypto.randomBytes(32).toString("base64");
}

const getContentType = (ext) => {
  const types = {
    ".html": "text/html",
    ".js": "application/javascript",
    ".css": "text/css",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
  };
  return types[ext.toLowerCase()] || "application/octet-stream";
};

const authRoutes = (req, res) => {
  const filePath = path.join(__dirname, "public", "index.html");

  // POST /auth/webauth/challenge
  if (req.url === "/auth/webauth/challenge" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const { admissionNumber } = JSON.parse(body);
      const challenge = generateChallenge();
      challenges[admissionNumber] = challenge;

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ challenge }));
    });
    return true;
  }

  if (req.url === "/auth/login") {
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message:
              "there was an error try to read the static file (index.html)",
          })
        );
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(content);
    });

    return true;
  }

  if (req.url === "/auth/vote" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const data = JSON.parse(body);
        const { admissionNumber, name, descriptor, candidate, fingerprint } =
          data;

        const challengeData = challenges[admissionNumber];
        if (!challengeData) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "No fingerprint challenge found" }));
          return;
        }

        const clientData = JSON.parse(
          Buffer.from(fingerprint.response.clientDataJSON, "base64").toString(
            "utf8"
          )
        );

        if (clientData.challenge !== challengeData.challenge) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid fingerprint challenge" }));
          return;
        }

        delete challenges[admissionNumber]; // clear after use

        // --- Handle registration or returning user ---
        let existingUserByFace = null;
        let existingUserByFingerprint = null;

        const users = await userModel.getAllUsers();

        // Check for face match
        const MATCH_THRESHOLD = 0.6;
        const euclideanDistance = (a, b) =>
          Math.sqrt(a.reduce((sum, val, i) => sum + (val - b[i]) ** 2, 0));

        existingUserByFace = users.find(
          (user) =>
            euclideanDistance(user.descriptor, descriptor) < MATCH_THRESHOLD
        );

        // Check for fingerprint match
        existingUserByFingerprint = users.find(
          (user) => user.credentialId === fingerprint.id
        );

        // 🛑 CASE 1: Returning user found (same face + fingerprint)
        if (
          existingUserByFace &&
          existingUserByFingerprint &&
          existingUserByFace.vote
        ) {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "This user has already voted.",
              name: existingUserByFace.name,
            })
          );
          return;
        }

        // 🆕 CASE 2: First-time voter — register both
        if (!existingUserByFace && !existingUserByFingerprint) {
          await userModel.addUser(admissionNumber, name, descriptor);
          await userModel.addFingerprint(
            admissionNumber,
            fingerprint.id,
            "mocked-public-key"
          );

          const all = await userModel.getAllUsers();
          const newUser = all.find(
            (u) => u.admissionNumber === admissionNumber
          );
          newUser.vote = candidate;
          fs.writeFileSync(
            path.join(__dirname, "db.json"),
            JSON.stringify(all, null, 2)
          );

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              message: "Vote cast successfully (new voter)",
              name,
            })
          );
          return;
        }

        // 🧩 CASE 3: Face or fingerprint seen before, but not both
        // This handles edge cases where user has face data but not fingerprint yet
        if (existingUserByFace && !existingUserByFingerprint) {
          existingUserByFace.credentialId = fingerprint.id;
          existingUserByFace.publicKey = "mocked-public-key";
          existingUserByFace.vote = candidate;
          fs.writeFileSync(
            path.join(__dirname, "db.json"),
            JSON.stringify(users, null, 2)
          );

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              message: "Vote cast successfully (fingerprint added)",
              name,
            })
          );
          return;
        }

        // 🧩 CASE 4: Fingerprint seen before but new face (should not happen normally)
        if (existingUserByFingerprint && !existingUserByFace) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error:
                "Fingerprint already registered to another user. Cannot vote again.",
            })
          );
          return;
        }

        // 🧩 CASE 5: Same face, but no previous vote
        if (existingUserByFace && !existingUserByFace.vote) {
          existingUserByFace.vote = candidate;
          fs.writeFileSync(
            path.join(__dirname, "db.json"),
            JSON.stringify(users, null, 2)
          );
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              message:
                "Vote cast successfully (returning user without prior vote)",
              name: existingUserByFace.name,
            })
          );
          return;
        }

        // Default safety net
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unhandled voting condition" }));
      } catch (err) {
        console.error("Error in /auth/vote:", err);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Internal server error" }));
      }
    });
    return true;
  }

  const publicDir = path.join(__dirname, "public");

  // Serve static files for URLs starting with '/auth/models' or NOT starting with '/auth'
  if (
    !req.url.startsWith("/auth/vote") &&
    (req.url.startsWith("/auth/models") || !req.url.startsWith("/auth"))
  ) {
    // Remove the leading '/auth' if present, so it matches your 'public' folder structure
    let safePath = req.url.startsWith("/auth") ? req.url.slice(5) : req.url;
    safePath = path.normalize(safePath).replace(/^(\.\.[\/\\])+/, "");

    const filePath = path.join(publicDir, safePath);

    if (fs.existsSync(filePath)) {
      const ext = path.extname(filePath);
      const contentType = getContentType(ext);
      const content = fs.readFileSync(filePath);
      res.writeHead(200, { "Content-Type": contentType });
      res.end(content);
      return true;
    } else {
      return false;
    }
  }

  return false;
};

module.exports = authRoutes;
