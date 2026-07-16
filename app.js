/**
 * app.js  —  Express Uygulama Fabrikası
 * Sunucuyu başlatmaz; sadece app nesnesini export eder.
 * Böylece test ortamında da kullanılabilir.
 */
import express  from 'express';
import dotenv   from 'dotenv';
import path     from 'path';
import { fileURLToPath } from 'url';
import apiRouter from './src/routes/api.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app       = express();

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// CORS — Geliştirme + üretim için güvenli
app.use((req, res, next) => {
  const allowed = process.env.CORS_ORIGIN ?? '*';
  res.header('Access-Control-Allow-Origin',  allowed);
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// İstek loglama (production'da sadece hatalı istekler)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms    = Date.now() - start;
    const level = res.statusCode >= 400 ? '🔴' : '🟢';
    console.log(`${level} ${req.method} ${req.url} ${res.statusCode} — ${ms}ms`);
  });
  next();
});

// ── Statik Dosyalar (Frontend) ────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── API Rotaları ──────────────────────────────────────────────────────────────
app.use('/api', apiRouter);

// ── SPA fallback: her bilinmeyen GET → index.html ─────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Genel Hata Yakalayıcı ─────────────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('💥 Yakalanmamış hata:', err.stack ?? err.message);
  res.status(500).json({
    success: false,
    error:   'Sunucu hatası',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Bir hata oluştu.',
  });
});

export default app;
