const path = require("path");
const fs = require("fs");
const userModel = require("./model");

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

    req.on("data", (chunk) => {
      body += chunk.toString();
    });

    req.on("end", async () => {
      try {
        const data = JSON.parse(body);
        const { admissionNumber, name, descriptor, candidate } = data;

        if (
          !admissionNumber ||
          !name ||
          !candidate ||
          !Array.isArray(descriptor) ||
          descriptor.length !== 128
        ) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid input data" }));
          return;
        }

        const result = await userModel.registerVoteByFace(
          name,
          admissionNumber,
          descriptor,
          candidate
        );

        if (result.status === "alreadyVoted") {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({ error: "Face already voted", name: result.name })
          );
        } else {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              message: "Vote cast successfully",
              status: result.status,
              name: result.name,
            })
          );
        }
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
