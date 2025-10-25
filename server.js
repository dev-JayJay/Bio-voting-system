// const express = require("express");
// const authRoutes = require("./routes.js");
// const app = express();

// app.use(authRoutes);
// app.get("/", (req, res) => {
//   try {
//     res.sendStatus(200).json({
//       message: "welcome to local face api routes",
//     });
//   } catch (error) {
//     console.log("error checking application health status", error);
//   }
// });

// app.listen(500, () => {
// console.log("Server running at http://localhost:5000");
// });

const http = require("http");
const authRoutes = require("./routes.js");

const server = http.createServer(async (req, res) => {

  if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ message: "welcome to local face api routes" }));
    return true;
  }

  const handle = await authRoutes(req, res);
  if (handle) return true;

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ message: "Route not found" }));
});

server.listen(5000, () => {
  console.log("Server running at http://localhost:5000");
});
