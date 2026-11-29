# Hostinger Node.js + MySQL Deployment Guide

This project runs on **Hostinger Node.js + Express + Hostinger MySQL (`u404375720_portfolio`)**:
- Express serves your built React app (`dist/`)
- Portfolio items & contact messages are stored in your **Hostinger MySQL** database (tables are created automatically on startup!)
- Uploaded videos, AI reels & thumbnails are saved directly on your Hostinger server (`server/uploads/`)

---

## Hostinger hPanel Node.js Web App Setup

1. **Build & Start settings:**
   - **Build command:** `npm run build` *(Note: `postinstall` automatically installs `server/` dependencies during `npm install`)*
   - **Start command:** `npm start` *(runs `node server/index.js`)*

2. **Environment Variables in Hostinger:**
   Add these keys in Hostinger's **Environment variables** section:
   - `DB_HOST` = `127.0.0.1` *(or `localhost` — check your Hostinger MySQL details)*
   - `DB_PORT` = `3306`
   - `DB_NAME` = `u404375720_portfolio`
   - `DB_USER` = `u404375720_portfoliouser` *(the MySQL username you created)*
   - `DB_PASSWORD` = *(your MySQL password)*
   - `ADMIN_PIN` = `2026` *(or your own custom admin PIN)*

3. **Click Deploy!**
   - Once deployed, visit `https://yourdomain.com/api/health` — it should return:
     `{"status":"ok","backend":"hostinger-express","database":"hostinger-mysql"}`

---

## Local Testing (Both Frontend + Express Backend)

Run in two terminals:
```bash
# Terminal 1 — Express Backend (port 5000)
npm start

# Terminal 2 — React Frontend (port 5173, auto-proxies /api & /uploads to 5000)
npm run dev
```
