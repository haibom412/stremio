const { addonBuilder } = require('stremio-addon-sdk');
const axios = require('axios');

const apis = {
    'ophim': 'https://ophim1.com',
    'kkphim': 'https://phimapi.com',
    'nguonc': 'https://phim.nguonc.com/api'
};

const axiosConfig = {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 10000
};

const builder = new addonBuilder({
    id: 'org.vi.megaphim',
    version: '3.1.0',
    name: 'Mega Phim Việt (Combo)',
    description: 'Kho phim OPhim, KKPhim và NguonC có tìm kiếm',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series'],
    // THÊM DÒNG extra ĐỂ CHO PHÉP TÌM KIẾM
    catalogs: [
        { type: 'movie', id: 'nguonc_movies', name: 'NguonC - Phim Mới', extra: [{ name: 'search', isRequired: false }] },
        { type: 'movie', id: 'kkphim_movies', name: 'KKPhim - Phim Mới', extra: [{ name: 'search', isRequired: false }] },
        { type: 'movie', id: 'ophim_movies', name: 'OPhim - Phim Mới', extra: [{ name: 'search', isRequired: false }] }
    ],
    idPrefixes: ['nguonc:', 'kkphim:', 'ophim:']
});

function getPoster(source, posterUrl, thumbUrl) {
    let url = posterUrl || thumbUrl || '';
    if (!url) return '';
    if (url.startsWith('http')) return url;
    if (source === 'nguonc') return url;
    return 'https://img.ophim1.com/uploads/movies/' + url;
}

// CẬP NHẬT HÀM CATALOG ĐỂ NHẬN TÌM KIẾM
builder.defineCatalogHandler(async ({ type, id, extra }) => {
    try {
        const source = id.split('_')[0]; 
        const query = extra.search; // Lấy từ khóa tìm kiếm
        let apiUrl = '';

        if (query) {
            // Nếu có từ khóa -> Gọi API Search
            if (source === 'nguonc') {
                apiUrl = `${apis[source]}/films/search?keyword=${encodeURIComponent(query)}`;
            } else {
                // KKPhim và OPhim dùng chung API search
                apiUrl = `${apis[source]}/v1/api/tim-kiem?keyword=${encodeURIComponent(query)}`;
            }
        } else {
            // Nếu không có từ khóa -> Lấy phim mới cập nhật
            if (source === 'nguonc') {
                apiUrl = `${apis[source]}/films/phim-moi-cap-nhat`;
            } else {
                apiUrl = `${apis[source]}/danh-sach/phim-moi-cap-nhat`;
            }
        }

        const res = await axios.get(apiUrl, axiosConfig);
        
        // Xử lý lấy mảng items (tùy thuộc vào từng API trả về)
        let items = [];
        if (res.data.items) items = res.data.items;
        else if (res.data.data && res.data.data.items) items = res.data.data.items;
        
        const metas = items.map(item => ({
            id: `${source}:${item.slug}`,
            type: 'movie',
            name: item.name,
            poster: getPoster(source, item.poster_url, item.thumb_url),
            description: item.origin_name || item.original_name || ''
        }));
        return { metas };
    } catch (e) { 
        return { metas: [] }; 
    }
});

builder.defineMetaHandler(async ({ type, id }) => {
    try {
        const parts = id.split(':');
        const source = parts[0];
        const slug = parts[1];
        
        let apiUrl = `${apis[source]}/phim/${slug}`;
        if (source === 'nguonc') apiUrl = `${apis[source]}/film/${slug}`;

        const res = await axios.get(apiUrl, axiosConfig);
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
            poster: getPoster(source, movie.poster_url, movie.thumb_url),
            description: movie.content || movie.description || '',
            videos: videos
        }};
    } catch (e) { 
        return { meta: {} }; 
    }
});

builder.defineStreamHandler(async ({ type, id }) => {
    try {
        const parts = id.split(':');
        const source = parts[0];
        const slug = parts[1];
        const epSlug = parts[2];

        let apiUrl = `${apis[source]}/phim/${slug}`;
        if (source === 'nguonc') apiUrl = `${apis[source]}/film/${slug}`;

        const res = await axios.get(apiUrl, axiosConfig);
        let streams = [];

        if (source === 'ophim' || source === 'kkphim') {
            const episodes = res.data.episodes[0].server_data;
            const ep = episodes.find(e => e.slug === epSlug || e.name === epSlug);
            if (ep && ep.link_m3u8) {
                streams.push({ title: `${source.toUpperCase()} Server`, url: ep.link_m3u8 });
            }
        } else if (source === 'nguonc') {
            const episodes = res.data.movie.episodes[0].items;
            const ep = episodes.find(e => e.slug === epSlug);
            if (ep && ep.embed) {
                streams.push({ title: `NguonC Server`, url: ep.embed });
            }
        }
        return { streams };
    } catch (e) { 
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
        // Xử lý query string cho phần tìm kiếm
        const queryParams = url.searchParams;
        const extra = {};
        if (queryParams.has('search')) {
            extra.search = queryParams.get('search');
        }

        const result = await addonInterface.get(resource, type, decodeURIComponent(id), extra);
        return res.status(200).json(result);
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};
