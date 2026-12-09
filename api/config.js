module.exports = function handler(request, response) {
    if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return response.status(405).json({ error: 'Method not allowed' });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

    response.setHeader('Cache-Control', 'public, max-age=300');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    if (!supabaseUrl || !supabasePublishableKey) {
        return response.status(503).json({ error: 'Supabase public configuration is not set' });
    }

    return response.status(200).json({ supabaseUrl, supabasePublishableKey });
}
