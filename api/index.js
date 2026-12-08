const { addonBuilder } = require('stremio-addon-sdk');
const axios = require('axios');

const NGUONC_API = 'https://phim.nguonc.com/api';

const axiosConfig = {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 10000
};

const builder = new addonBuilder({
    id: 'org.vi.nguoncfast',
    version: '1.0.0',
    name: 'NguonC Tốc Độ Cao',
    description: 'Xem phim NguonC mượt mà',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series'],
    catalogs: [
        { type: 'movie', id: 'nguonc_movies', name: 'NguonC - Phim Mới' }
    ],
    idPrefixes: ['nguonc:']
});

builder.defineCatalogHandler(async ({ type, id }) => {
    try {
        const res = await axios.get(`${NGUONC_API}/films/phim-moi-cap-nhat`, axiosConfig);
        // NguonC trả về data.items
        const items = res.data.items || res.data.data?.items || [];
        
        const metas = items.map(item => ({
            id: `nguonc:${item.slug}`,
            type: 'movie',
            name: item.name,
            poster: item.poster_url || item.thumb_url || '',
            description: item.original_name || ''
        }));
        return { metas };
    } catch (e) { 
        console.error("Catalog Error:", e.message);
        return { metas: [] }; 
    }
});

builder.defineMetaHandler(async ({ type, id }) => {
    try {
        const slug = id.replace('nguonc:', '');
        const res = await axios.get(`${NGUONC_API}/film/${slug}`, axiosConfig);
        const movie = res.data.movie;

        let videos = [];
        if (movie.episodes && movie.episodes.length > 0) {
            videos = movie.episodes[0].items.map(ep => ({
                id: `nguonc:${slug}:${ep.slug}`,
                title: ep.name,
                released: new Date().toISOString()
            }));
        }

        return { meta: {
            id: id,
            type: type,
            name: movie.name,
            poster: movie.poster_url || movie.thumb_url || '',
            description: movie.description,
            videos: videos
        }};
    } catch (e) { 
        console.error("Meta Error:", e.message);
        return { meta: {} }; 
    }
});

builder.defineStreamHandler(async ({ type, id }) => {
    try {
        const parts = id.split(':');
        const slug = parts[1];
        const epSlug = parts[2];

        const res = await axios.get(`${NGUONC_API}/film/${slug}`, axiosConfig);
        let streams = [];

        if (res.data.movie.episodes && res.data.movie.episodes.length > 0) {
            const episodes = res.data.movie.episodes[0].items;
            const ep = episodes.find(e => e.slug === epSlug);
            
            if (ep && ep.embed) {
                streams.push({ title: `NguonC Server`, url: ep.embed });
            }
        }
        return { streams };
    } catch (e) { 
        console.error("Stream Error:", e.message);
        return { streams: [] }; 
    }
});

const addonInterface = builder.getInterface();

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');

    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname;

    if (path === '/' || path === '/manifest.json') {
        return res.status(200).json(addonInterface.manifest);
    }

    const match = path.match(/^\/([^/]+)\/([^/]+)\/(.+)\.json$/);
    if (!match) return res.status(404).json({ error: 'Not found' });

    const [, resource, type, id] = match;
    
    try {
        const result = await addonInterface.get(resource, type, decodeURIComponent(id));
        return res.status(200).json(result);
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};
