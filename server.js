const express = require('express');
const cors = require('cors');
const { publishArticle } = require('./src/publisher_network');

const app = express();
app.use(cors());
app.use(express.json());

// Health Check Endpoint (used by Docker HEALTHCHECK)
app.get('/', (req, res) => {
    res.json({ status: 'ok', service: 'auto-article-post', uptime: process.uptime() });
});

// Main Publishing Endpoint
// POST /publish
// Body: { "domain": "activoblog.com", "title": "My Title", "content_html": "<p>Content</p>" }
app.post('/publish', async (req, res) => {
    const { domain, title, content_html } = req.body;

    if (!domain || !title || !content_html) {
        return res.status(400).json({ error: 'domain, title and content_html inputs are required' });
    }

    try {
        console.log(`\n=================================================`);
        console.log(`📡 Incoming Request to publish on: ${domain}`);
        console.log(`📝 Title: ${title}`);
        
        // This will attempt the fast network publish first, handling fallback auth if needed
        const publishedUrl = await publishArticle(domain, title, content_html);
        
        console.log(`✅ Success: ${publishedUrl}`);
        console.log(`=================================================\n`);
        
        res.json({ success: true, link: publishedUrl });
    } catch (error) {
        console.error("❌ API Error: ", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

const PORT = 3002;
app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`🚀 Automated Blog Publisher Server is live!`);
    console.log(`📍 Listening on: http://localhost:${PORT}`);
    console.log(`✅ Send POST requests to http://localhost:${PORT}/publish`);
    console.log("Expected Body: { domain: 'site.com', title: '...', content_html: '...' }");
    console.log(`========================================\n`);
});
