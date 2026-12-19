import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CITY_PRESETS } from './cities.js';
import { POI_CACHE_CLEANUP_INTERVAL_MS, fetchStationPoiSummary, pruneExpiredMemoryPoiCache, pruneExpiredPoiCache, } from './poiService.js';
import { calculateCityBudgetMillions, } from '../shared/types.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname.includes('dist-server')
    ? path.resolve(__dirname, '..', '..')
    : path.resolve(__dirname, '..');
const SAVES_DIR = path.join(ROOT_DIR, 'data', 'saves');
const CACHE_DIR = path.join(ROOT_DIR, 'data', 'cache');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const app = express();
const PORT = Number(process.env.PORT ?? 3001);
app.disable('x-powered-by');
app.set('trust proxy', 1);
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
app.use(cors((req, callback) => {
    const origin = req.header('origin');
    if (!origin) {
        return callback(null, { origin: true });
    }
    if (ALLOWED_ORIGINS.length > 0) {
        return callback(null, { origin: ALLOWED_ORIGINS.includes(origin) });
    }
    if (process.env.NODE_ENV !== 'production') {
        return callback(null, { origin: true });
    }
    // Allow same-origin requests in production (e.g. Cloud Run default URL)
    const reqHost = req.header('x-forwarded-host') || req.header('host');
    try {
        const originHost = new URL(origin).host;
        if (reqHost && originHost === reqHost) {
            return callback(null, { origin: true });
        }
    }
    catch {
        // Invalid Origin header
    }
    return callback(null, { origin: false });
}));
const CSP_DIRECTIVES = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.openstreetmap.org https://*.tile.opentopomap.org https://*.basemaps.cartocdn.com https://tile.tracestrack.com https://img.buymeacoffee.com",
    "connect-src 'self' https://router.project-osrm.org https://*.openstreetmap.org https://*.basemaps.cartocdn.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
].join('; ');
app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader('Content-Security-Policy', CSP_DIRECTIVES);
    next();
});
app.use(express.json({ limit: '2mb' }));
function isValidLatLng(lat, lng) {
    return (typeof lat === 'number' &&
        typeof lng === 'number' &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180);
}
const rateBuckets = new Map();
function pruneExpiredRateBuckets() {
    const now = Date.now();
    let removed = 0;
    for (const [key, entry] of rateBuckets.entries()) {
        if (now > entry.resetAt) {
            rateBuckets.delete(key);
            removed += 1;
        }
    }
    return removed;
}
function checkRateLimit(key, maxRequests, windowMs = 60_000) {
    if (process.env.NODE_ENV === 'test')
        return true;
    if (rateBuckets.size > 5000) {
        pruneExpiredRateBuckets();
    }
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now > entry.resetAt) {
        rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
        return true;
    }
    if (entry.count >= maxRequests)
        return false;
    entry.count += 1;
    return true;
}
function serverSavesEnabled() {
    if (process.env.ENABLE_SERVER_SAVES === 'true')
        return true;
    return process.env.NODE_ENV !== 'production';
}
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
app.post('/api/pois/station', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(`poi:${clientIp}`, 60)) {
        res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
        return;
    }
    const body = req.body;
    if (!isValidLatLng(body?.lat, body?.lng)) {
        res.status(400).json({ error: 'Invalid coordinates.' });
        return;
    }
    const summary = await fetchStationPoiSummary(Number(body.lat), Number(body.lng), CACHE_DIR);
    res.json({ poiProfile: summary });
});
app.get('/api/cities/search', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(`search:${clientIp}`, 25)) {
        res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
        return;
    }
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
        res.json({ results: [] });
        return;
    }
    try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&extratags=1&limit=6&q=${encodeURIComponent(q)}`;
        const response = await fetch(url, {
            headers: {
                'User-Agent': 'mcs-metro/1.0 (urban transit simulator)',
                'Accept-Language': 'pt-BR,pt,en',
            },
            signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
            res.status(502).json({ error: 'Failed to query OpenStreetMap Nominatim.' });
            return;
        }
        const raw = (await response.json());
        const results = raw.map((item) => {
            const cityName = item.address?.city ||
                item.address?.town ||
                item.address?.municipality ||
                item.name ||
                item.display_name.split(',')[0].trim();
            const state = item.address?.state || item.address?.country || 'Custom';
            const parsedPop = Number(String(item.extratags?.population ?? '').replace(/[^\d]/g, ''));
            return {
                id: `osm-${item.place_id}`,
                name: cityName,
                state,
                displayName: item.display_name,
                lat: Number(item.lat),
                lng: Number(item.lon),
                populationCount: parsedPop > 1000 ? parsedPop : undefined,
            };
        });
        res.json({ results });
    }
    catch (err) {
        console.error('Nominatim search error:', err);
        res.status(502).json({ error: 'Failed to search city on OpenStreetMap.' });
    }
});
app.post('/api/cities/custom', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(`custom:${clientIp}`, 20)) {
        res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
        return;
    }
    const body = req.body;
    if (!body?.name || !isValidLatLng(body.lat, body.lng)) {
        res.status(400).json({ error: 'Name, latitude, and longitude are required.' });
        return;
    }
    const name = body.name;
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const state = body.state || 'OSM';
    const poles = [
        {
            id: `pole-center-${Date.now()}`,
            name: `Centro — ${name}`,
            category: 'centro',
            lat,
            lng,
            populationWeight: 220,
            dailyTripsGenerated: 75000,
            description: 'Núcleo urbano central identificado via OpenStreetMap.',
        },
    ];
    // Try fetching real POIs from Overpass API
    try {
        const query = `
      [out:json][timeout:4];
      (
        node["amenity"~"university|hospital|bus_station"](around:10000,${lat},${lng});
        node["aeroway"="aerodrome"](around:15000,${lat},${lng});
        node["place"~"suburb|town"](around:9000,${lat},${lng});
      );
      out body 12;
    `;
        const ovResp = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(query)}`,
            signal: AbortSignal.timeout(4500),
        });
        if (ovResp.ok) {
            const ovData = (await ovResp.json());
            const seenNames = new Set([poles[0].name.toLowerCase()]);
            for (const el of ovData.elements ?? []) {
                if (!el.lat || !el.lon || !el.tags?.name)
                    continue;
                const n = el.tags.name.trim();
                if (seenNames.has(n.toLowerCase()))
                    continue;
                seenNames.add(n.toLowerCase());
                let category = 'polo';
                let weight = 140;
                let trips = 38000;
                let desc = 'Polo urbano mapeado via OpenStreetMap.';
                if (el.tags.amenity === 'university') {
                    category = 'universidade';
                    weight = 150;
                    trips = 52000;
                    desc = 'Polo universitário com alta demanda diária.';
                }
                else if (el.tags.amenity === 'hospital') {
                    category = 'hospital';
                    weight = 130;
                    trips = 34000;
                    desc = 'Complexo hospitalar e serviços de saúde.';
                }
                else if (el.tags.amenity === 'bus_station') {
                    category = 'terminal';
                    weight = 175;
                    trips = 58000;
                    desc = 'Terminal rodoviário / integração de transporte.';
                }
                else if (el.tags.aeroway === 'aerodrome') {
                    category = 'aeroporto';
                    weight = 90;
                    trips = 42000;
                    desc = 'Aeroporto / aeródromo regional.';
                }
                poles.push({
                    id: `ov-${el.id}`,
                    name: n,
                    category,
                    lat: el.lat,
                    lng: el.lon,
                    populationWeight: weight,
                    dailyTripsGenerated: trips,
                    description: desc,
                });
                if (poles.length >= 7)
                    break;
            }
        }
    }
    catch {
        // Fallback gracefully if Overpass times out
    }
    const popCount = body.populationCount ?? 450_000;
    const popFormatted = popCount >= 1_000_000
        ? `${(popCount / 1_000_000).toFixed(2).replace('.', ',')}M hab.`
        : `${Math.round(popCount / 1000)} mil hab.`;
    const preset = {
        id: `custom-${sanitizeId(name.toLowerCase())}-${Date.now().toString(36)}`,
        name,
        state,
        center: [lat, lng],
        zoom: 13,
        population: popFormatted,
        populationCount: popCount,
        description: `Mapa personalizado de ${name} gerado a partir do OpenStreetMap.`,
        initialBudgetMillions: calculateCityBudgetMillions(popCount),
        profile: {
            carsFleet: 'Estimativa urbana dinâmica',
            modalSplitCarPct: 48,
            modalSplitTransitPct: 32,
            topography: 'Mapeamento aberto OpenStreetMap',
            mobilityChallenges: [
                `Integrar o centro de ${name} aos bairros e polos regionais`,
                'Combinar linhas alimentadoras de Ônibus/Teleférico com Metrô ou VLT em Terminais Centralizadores',
            ],
        },
        poles,
    };
    res.json({ city: preset });
});
app.get('/api/saves', async (_req, res) => {
    if (!serverSavesEnabled()) {
        res.json({ saves: [] });
        return;
    }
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
        res.status(500).json({ error: 'Failed to list saved maps.' });
    }
});
app.post('/api/saves', async (req, res) => {
    if (!serverSavesEnabled()) {
        res.status(403).json({ error: 'Server saves are disabled in production; use IndexedDB.' });
        return;
    }
    try {
        await ensureSavesDir();
        const body = req.body;
        if (!body || !body.id || !body.cityId || !body.cityName) {
            res.status(400).json({ error: 'Invalid payload for saving map.' });
            return;
        }
        const safeId = sanitizeId(body.id);
        if (!safeId) {
            res.status(400).json({ error: 'Invalid ID.' });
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
            tariffConfig: body.tariffConfig,
            operatingSchedules: body.operatingSchedules,
            updatedAt: new Date().toISOString(),
        };
        await fs.writeFile(path.join(SAVES_DIR, `${safeId}.json`), JSON.stringify(saveRecord, null, 2), 'utf-8');
        res.json({ save: saveRecord });
    }
    catch (err) {
        console.error('Failed to save network:', err);
        res.status(500).json({ error: 'Failed to save map.' });
    }
});
app.delete('/api/saves/:id', async (req, res) => {
    if (!serverSavesEnabled()) {
        res.status(403).json({ error: 'Server saves are disabled in production; use IndexedDB.' });
        return;
    }
    try {
        await ensureSavesDir();
        const safeId = sanitizeId(req.params.id);
        if (!safeId) {
            res.status(400).json({ error: 'Invalid ID.' });
            return;
        }
        const target = path.join(SAVES_DIR, `${safeId}.json`);
        await fs.unlink(target);
        res.json({ deleted: true, id: safeId });
    }
    catch (err) {
        if (err?.code === 'ENOENT') {
            res.status(404).json({ error: 'Saved map not found.' });
            return;
        }
        console.error('Failed to delete save:', err);
        res.status(500).json({ error: 'Failed to delete saved map.' });
    }
});
if (process.env.NODE_ENV === 'production') {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
}
export { app };
if (process.env.NODE_ENV !== 'test') {
    const runPeriodicCacheCleanup = () => {
        pruneExpiredPoiCache(CACHE_DIR).catch(() => undefined);
        pruneExpiredMemoryPoiCache();
        pruneExpiredRateBuckets();
    };
    runPeriodicCacheCleanup();
    const cleanupTimer = setInterval(runPeriodicCacheCleanup, POI_CACHE_CLEANUP_INTERVAL_MS);
    cleanupTimer.unref();
    app.listen(PORT, () => {
        console.log(`[mcs-metro] Node.js server listening on http://localhost:${PORT}`);
    });
}
