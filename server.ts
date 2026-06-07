import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database("vault.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    face_id_ref TEXT
  );

  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    name TEXT,
    encrypted_blob BLOB,
    iv TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Migration: Ensure face_id_ref column exists
try {
  const tableInfo = db.prepare("PRAGMA table_info(users)").all() as any[];
  const hasFaceIdRef = tableInfo.some(col => col.name === 'face_id_ref');
  if (!hasFaceIdRef) {
    db.exec("ALTER TABLE users ADD COLUMN face_id_ref TEXT");
  }
} catch (err) {
  console.error("Migration error:", err);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // --- Auth Endpoints ---
  app.post("/api/auth/register", (req, res) => {
    const { username, faceIdRef } = req.body;
    if (!username || !faceIdRef) return res.status(400).json({ error: "Username and Face ID required" });

    const existing = db.prepare("SELECT id, face_id_ref FROM users WHERE username = ?").get(username) as any;
    
    if (existing) {
      // If user exists but has no face ref (legacy user), allow "repairing" the account
      if (!existing.face_id_ref) {
        db.prepare("UPDATE users SET face_id_ref = ? WHERE id = ?").run(faceIdRef, existing.id);
        return res.json({ success: true, userId: existing.id, message: "Account repaired with Face ID" });
      }
      return res.status(400).json({ error: "User already exists" });
    }

    const id = Math.random().toString(36).substring(2);
    db.prepare("INSERT INTO users (id, username, face_id_ref) VALUES (?, ?, ?)").run(id, username, faceIdRef);
    res.json({ success: true, userId: id });
  });

  app.post("/api/auth/login/get-ref", (req, res) => {
    const { username } = req.body;
    const user = db.prepare("SELECT id, face_id_ref FROM users WHERE username = ?").get(username) as any;
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ userId: user.id, faceIdRef: user.face_id_ref });
  });

  // --- File Endpoints ---
  app.post("/api/files/upload", express.raw({ type: "application/octet-stream", limit: "10mb" }), (req, res) => {
    const userId = req.headers["x-user-id"] as string;
    const fileName = req.headers["x-file-name"] as string;
    const iv = req.headers["x-iv"] as string;

    if (!userId || !fileName || !iv) return res.status(400).json({ error: "Missing metadata" });

    const id = Math.random().toString(36).substring(2);
    db.prepare("INSERT INTO files (id, user_id, name, encrypted_blob, iv) VALUES (?, ?, ?, ?, ?)").run(
      id,
      userId,
      fileName,
      req.body,
      iv
    );

    res.json({ success: true, id });
  });

  app.get("/api/files", (req, res) => {
    const userId = req.headers["x-user-id"] as string;
    if (!userId) return res.status(400).json({ error: "User ID required" });

    const files = db.prepare("SELECT id, name, created_at, iv FROM files WHERE user_id = ? ORDER BY created_at DESC").all(userId);
    res.json(files);
  });

  app.get("/api/files/:id", (req, res) => {
    const file = db.prepare("SELECT * FROM files WHERE id = ?").get(req.params.id) as any;
    if (!file) return res.status(404).json({ error: "File not found" });

    res.setHeader("x-file-name", file.name);
    res.setHeader("x-iv", file.iv);
    res.send(file.encrypted_blob);
  });

  app.delete("/api/files/:id", (req, res) => {
    db.prepare("DELETE FROM files WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
