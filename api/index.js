const { addonBuilder } = require('stremio-addon-sdk');
const axios = require('axios');

const apis = {
    'ophim': 'https://ophim1.com',
    'kkphim': 'https://phimapi.com',
    'nguonc': 'https://phim.nguonc.com/api'
};

const builder = new addonBuilder({
    id: 'org.vi.megaphim',
    version: '1.0.0',
    name: 'Mega Phim Việt',
    description: 'Addon tổng hợp phim Việt',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series'],
    catalogs: [
        { type: 'movie', id: 'ophim_movies', name: 'OPhim - Mới Cập Nhật' },
        { type: 'movie', id: 'kkphim_movies', name: 'KKPhim - Mới Cập Nhật' },
        { type: 'movie', id: 'nguonc_movies', name: 'NguonC - Mới Cập Nhật' }
    ],
    idPrefixes: ['ophim:', 'kkphim:', 'nguonc:']
});

builder.defineCatalogHandler(async ({ type, id }) => {
    try {
        const source = id.split('_')[0];
        let apiUrl = apis[source] + '/danh-sach/phim-moi-cap-nhat';
        if (source === 'nguonc') apiUrl = apis[source] + '/films/phim-moi-cap-nhat';
        const res = await axios.get(apiUrl);
        const items = res.data.items || res.data.movies || [];
        const metas = items.map(item => ({
            id: `${source}:${item.slug}`,
            type: 'movie',
            name: item.name,
            poster: item.poster_url ? 'https://img.ophim1.com/uploads/movies/' + item.poster_url : item.thumb_url,
            description: item.origin_name || item.original_name
        }));
        return { metas };
    } catch (e) { return { metas: [] }; }
});

builder.defineMetaHandler(async ({ type, id }) => {
    try {
        const parts = id.split(':');
        const source = parts[0];
        const slug = parts[1];
        let apiUrl = `${apis[source]}/phim/${slug}`;
        if (source === 'nguonc') apiUrl = `${apis[source]}/film/${slug}`;
        const res = await axios.get(apiUrl);
        const movie = res.data.movie || res.data;
        
        let videos = [];
        if (res.data.episodes && res.data.episodes[0] && res.data.episodes[0].server_data) {
            videos = res.data.episodes[0].server_data.map(ep => ({
                id: `${source}:${slug}:${ep.slug || ep.name}`,
                title: ep.name,
                released: new Date().toISOString()
            }));
        } else if (movie.episodes && movie.episodes[0] && movie.episodes[0].items) {
             videos = movie.episodes[0].items.map(ep => ({
                id: `${source}:${slug}:${ep.slug}`,
                title: ep.name,
                released: new Date().toISOString()
            }));
        }
        return { meta: {
            id: id,
            type: type,
            name: movie.name,
            poster: movie.poster_url ? 'https://img.ophim1.com/uploads/movies/' + movie.poster_url : movie.thumb_url,
            description: movie.content || movie.description,
            videos: videos
        }};
    } catch (e) { return { meta: {} }; }
});

builder.defineStreamHandler(async ({ type, id }) => {
    try {
        const parts = id.split(':');
        const source = parts[0];
        const slug = parts[1];
        const epSlug = parts[2];
        let apiUrl = `${apis[source]}/phim/${slug}`;
        if (source === 'nguonc') apiUrl = `${apis[source]}/film/${slug}`;
        const res = await axios.get(apiUrl);
        let streams = [];
        if (source === 'ophim' || source === 'kkphim') {
            const episodes = res.data.episodes[0].server_data;
            const ep = episodes.find(e => e.slug === epSlug || e.name === epSlug);
            if (ep && ep.link_m3u8) streams.push({ title: `${source.toUpperCase()}`, url: ep.link_m3u8 });
        } else if (source === 'nguonc') {
            const episodes = res.data.movie.episodes[0].items;
            const ep = episodes.find(e => e.slug === epSlug);
            if (ep && ep.embed) streams.push({ title: `${source.toUpperCase()}`, url: ep.embed });
        }
        return { streams };
    } catch (e) { return { streams: [] }; }
});

const addonInterface = builder.getInterface();

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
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
