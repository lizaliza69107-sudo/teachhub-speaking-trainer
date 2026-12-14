/**
 * TeachHub Speaking AI — production API + static host.
 */
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiApp } from './createApi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8787);

const app = createApiApp();

const dist = path.join(root, 'dist');
app.use(express.static(dist));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(dist, 'index.html'), (err) => {
    if (err) next();
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[teachhub] API listening on http://127.0.0.1:${PORT}`);
  console.log(
    `[teachhub] XAI_API_KEY ${process.env.XAI_API_KEY ? 'present' : 'MISSING — voice minting will 503'}`,
  );
});
