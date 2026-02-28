import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import crypto from "crypto";
import Database from "better-sqlite3";

const db = new Database("payments.db");
db.exec(`
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    order_id TEXT,
    status TEXT,
    amount TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Cryptomus API Config (Placeholders)
  const MERCHANT_ID = process.env.CRYPTOMUS_MERCHANT_ID || "placeholder_merchant";
  const API_KEY = process.env.CRYPTOMUS_API_KEY || "placeholder_api_key";

  // API Routes
  app.post("/api/create-payment", async (req, res) => {
    try {
      const { amount, orderId } = req.body;
      
      const payload = {
        amount: amount.toString(),
        currency: "USD",
        order_id: orderId,
        url_callback: `${process.env.APP_URL}/api/webhook/cryptomus`,
        url_return: `${process.env.APP_URL}/?payment=success&orderId=${orderId}`,
      };

      const data = Buffer.from(JSON.stringify(payload)).toString("base64");
      const sign = crypto
        .createHash("md5")
        .update(data + API_KEY)
        .digest("hex");

      // In a real app, you'd fetch to Cryptomus here
      // const response = await fetch('https://api.cryptomus.com/v1/payment', {
      //   method: 'POST',
      //   headers: { merchant: MERCHANT_ID, sign, 'Content-Type': 'application/json' },
      //   body: JSON.stringify(payload)
      // });
      // const result = await response.json();
      
      // For demo purposes, we return a mock checkout URL
      // In production, this would be result.result.url
      const mockCheckoutUrl = `https://checkout.cryptomus.com/pay/mock-${orderId}`;
      
      db.prepare("INSERT INTO payments (id, order_id, status, amount) VALUES (?, ?, ?, ?)").run(
        orderId, orderId, 'pending', amount.toString()
      );

      res.json({ url: mockCheckoutUrl, orderId });
    } catch (error) {
      console.error("Payment creation error:", error);
      res.status(500).json({ error: "Failed to create payment" });
    }
  });

  app.get("/api/check-payment/:orderId", (req, res) => {
    const { orderId } = req.params;
    const payment = db.prepare("SELECT * FROM payments WHERE order_id = ?").get(orderId) as any;
    
    // For demo: if orderId starts with 'demo-', we treat it as paid after 2 seconds
    // or if the user clicks a "Simulate Success" button which we'll handle via a mock route
    res.json({ status: payment?.status || 'not_found' });
  });

  app.post("/api/simulate-success", (req, res) => {
    const { orderId } = req.body;
    db.prepare("UPDATE payments SET status = 'paid' WHERE order_id = ?").run(orderId);
    res.json({ success: true });
  });

  app.post("/api/webhook/cryptomus", (req, res) => {
    const { order_id, status } = req.body;
    if (status === 'paid' || status === 'completed') {
      db.prepare("UPDATE payments SET status = 'paid' WHERE order_id = ?").run(order_id);
    }
    res.sendStatus(200);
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
