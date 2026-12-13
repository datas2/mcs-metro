import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CITY_PRESETS } from './cities.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname.includes('dist-server')
    ? path.resolve(__dirname, '..', '..')
    : path.resolve(__dirname, '..');
const SAVES_DIR = path.join(ROOT_DIR, 'data', 'saves');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const app = express();
const PORT = Number(process.env.PORT ?? 3001);
app.use(cors());
app.use(express.json({ limit: '5mb' }));
async function ensureSavesDir() {
    await fs.mkdir(SAVES_DIR, { recursive: true });
}
function sanitizeId(raw) {
    return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}
app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'mcs-metro-server', timestamp: new Date().toISOString() });
});
app.get('/api/cities', (_req, res) => {
    res.json({ cities: CITY_PRESETS });
});
app.get('/api/saves', async (_req, res) => {
    try {
        await ensureSavesDir();
        const files = await fs.readdir(SAVES_DIR);
        const saves = [];
        for (const file of files) {
            if (!file.endsWith('.json'))
                continue;
            try {
                const content = await fs.readFile(path.join(SAVES_DIR, file), 'utf-8');
                saves.push(JSON.parse(content));
            }
            catch {
                // Ignore corrupted save files
            }
        }
        saves.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        res.json({ saves });
    }
    catch (err) {
        console.error('Failed to list saves:', err);
        res.status(500).json({ error: 'Falha ao listar mapas salvos.' });
    }
});
app.post('/api/saves', async (req, res) => {
    try {
        await ensureSavesDir();
        const body = req.body;
        if (!body || !body.id || !body.cityId || !body.cityName) {
            res.status(400).json({ error: 'Dados inválidos para salvar o mapa.' });
            return;
        }
        const safeId = sanitizeId(body.id);
        if (!safeId) {
            res.status(400).json({ error: 'ID inválido.' });
            return;
        }
        const saveRecord = {
            id: safeId,
            name: body.name?.trim() || `${body.cityName} — Rede`,
            cityId: body.cityId,
            cityName: body.cityName,
            center: body.center ?? [-22.9056, -47.0608],
            zoom: body.zoom ?? 13,
            budgetMillions: body.budgetMillions ?? 0,
            stations: Array.isArray(body.stations) ? body.stations : [],
            lines: Array.isArray(body.lines) ? body.lines : [],
            updatedAt: new Date().toISOString(),
        };
        await fs.writeFile(path.join(SAVES_DIR, `${safeId}.json`), JSON.stringify(saveRecord, null, 2), 'utf-8');
        res.json({ save: saveRecord });
    }
    catch (err) {
        console.error('Failed to save network:', err);
        res.status(500).json({ error: 'Falha ao salvar mapa.' });
    }
});
app.delete('/api/saves/:id', async (req, res) => {
    try {
        await ensureSavesDir();
        const safeId = sanitizeId(req.params.id);
        if (!safeId) {
            res.status(400).json({ error: 'ID inválido.' });
            return;
        }
        const target = path.join(SAVES_DIR, `${safeId}.json`);
        await fs.unlink(target);
        res.json({ deleted: true, id: safeId });
    }
    catch (err) {
        if (err?.code === 'ENOENT') {
            res.status(404).json({ error: 'Mapa salvo não encontrado.' });
            return;
        }
        console.error('Failed to delete save:', err);
        res.status(500).json({ error: 'Falha ao remover mapa.' });
    }
});
if (process.env.NODE_ENV === 'production') {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
}
app.listen(PORT, () => {
    console.log(`[mcs-metro] Node.js server listening on http://localhost:${PORT}`);
});
