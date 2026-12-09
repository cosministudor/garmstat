import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}

function bytesToBase64Url(bytes: Uint8Array) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function randomBytes(length: number) {
    return crypto.getRandomValues(new Uint8Array(length));
}

async function sha256(value: string) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return bytesToBase64Url(new Uint8Array(digest));
}

async function pkceChallenge(verifier: string) {
    return sha256(verifier);
}

function base64ToBytes(value: string) {
    const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
    const binary = atob(base64);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function encryptionKey() {
    const key = Deno.env.get("GARMIN_TOKEN_ENCRYPTION_KEY");
    if (!key) throw new Error("GARMIN_TOKEN_ENCRYPTION_KEY is not configured");
    const bytes = base64ToBytes(key);
    if (bytes.length !== 32) throw new Error("GARMIN_TOKEN_ENCRYPTION_KEY must be a 32-byte base64 key");
    return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptSecret(value: string) {
    const iv = randomBytes(12);
    const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        await encryptionKey(),
        new TextEncoder().encode(value),
    );
    return JSON.stringify({ iv: bytesToBase64Url(iv), data: bytesToBase64Url(new Uint8Array(ciphertext)) });
}

function adminClient() {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceRoleKey) throw new Error("Supabase service configuration is missing");
    return createClient(url, serviceRoleKey);
}

async function authenticatedUser(req: Request) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!supabaseUrl || !anonKey) throw new Error("Supabase public configuration is missing");

    const client = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) throw new Error("Authentication required");
    return data.user;
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const url = new URL(req.url);
        const action = url.searchParams.get("action") ?? "start";

        if (action === "callback") {
            const code = url.searchParams.get("code");
            const returnedState = url.searchParams.get("state");
            const error = url.searchParams.get("error");
            if (error) throw new Error(url.searchParams.get("error_description") ?? error);
            if (!code || !returnedState) throw new Error("Missing OAuth callback parameters");

            const stateHash = await sha256(returnedState);
            const admin = adminClient();
            const { data: connection, error: lookupError } = await admin
                .from("garmin_connections")
                .select("id,user_id,oauth_code_verifier,oauth_redirect_uri")
                .eq("oauth_state_hash", stateHash)
                .eq("provider", "garmin_personal")
                .maybeSingle();
            if (lookupError) throw lookupError;
            if (!connection?.oauth_code_verifier) throw new Error("Invalid or expired OAuth state");

            const tokenResponse = await fetch(Deno.env.get("GARMIN_TOKEN_URL") ?? "", {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
                body: new URLSearchParams({
                    grant_type: "authorization_code",
                    code,
                    redirect_uri: connection.oauth_redirect_uri,
                    code_verifier: connection.oauth_code_verifier,
                    client_id: Deno.env.get("GARMIN_CLIENT_ID") ?? "",
                    client_secret: Deno.env.get("GARMIN_CLIENT_SECRET") ?? "",
                }),
            });
            const tokens = await tokenResponse.json();
            if (!tokenResponse.ok) throw new Error(tokens.error_description ?? tokens.error ?? "Garmin token exchange failed");

            const expiresAt = typeof tokens.expires_in === "number"
                ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
                : null;

            const { error: updateError } = await admin
                .from("garmin_connections")
                .update({
                    status: "connected",
                    token_ciphertext: await encryptSecret(tokens.access_token),
                    refresh_token_ciphertext: tokens.refresh_token ? await encryptSecret(tokens.refresh_token) : null,
                    token_expires_at: expiresAt,
                    oauth_state_hash: null,
                    oauth_code_verifier: null,
                })
                .eq("id", connection.id)
                .eq("user_id", connection.user_id);
            if (updateError) throw updateError;

            return Response.redirect(`${Deno.env.get("APP_URL") ?? url.origin}/?garmin=connected`, 302);
        }

        if (req.method !== "POST") return json({ error: "POST required" }, 405);

        const body = await req.json().catch(() => ({}));
        const requestedAction = typeof body.action === "string" ? body.action : action;
        if (requestedAction !== "start") return json({ error: "Unknown action" }, 400);

        const user = await authenticatedUser(req);
        const admin = adminClient();

        if (requestedAction === "start") {
            const authUrl = Deno.env.get("GARMIN_AUTH_URL");
            const tokenUrl = Deno.env.get("GARMIN_TOKEN_URL");
            const clientId = Deno.env.get("GARMIN_CLIENT_ID");
            const redirectUri = Deno.env.get("GARMIN_REDIRECT_URL");
            if (!authUrl || !tokenUrl || !clientId || !Deno.env.get("GARMIN_CLIENT_SECRET") || !redirectUri) {
                return json({ error: "Garmin OAuth configuration is incomplete" }, 503);
            }

            const state = bytesToBase64Url(randomBytes(32));
            const verifier = bytesToBase64Url(randomBytes(64));
            const challenge = await pkceChallenge(verifier);
            const stateHash = await sha256(state);

            const { error: upsertError } = await admin
                .from("garmin_connections")
                .upsert({
                    user_id: user.id,
                    provider: "garmin_personal",
                    status: "pending",
                    oauth_state_hash: stateHash,
                    oauth_code_verifier: verifier,
                    oauth_redirect_uri: redirectUri,
                    scopes: (Deno.env.get("GARMIN_SCOPES") ?? "").split(/\s+/).filter(Boolean),
                }, { onConflict: "user_id,provider" });
            if (upsertError) throw upsertError;

            const authorization = new URL(authUrl);
            authorization.searchParams.set("response_type", "code");
            authorization.searchParams.set("client_id", clientId);
            authorization.searchParams.set("redirect_uri", redirectUri);
            authorization.searchParams.set("state", state);
            authorization.searchParams.set("code_challenge", challenge);
            authorization.searchParams.set("code_challenge_method", "S256");
            const scopes = Deno.env.get("GARMIN_SCOPES");
            if (scopes) authorization.searchParams.set("scope", scopes);

            return json({ authorization_url: authorization.toString() });
        }

        return json({ error: "Unknown action" }, 400);
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Garmin OAuth failed" }, 400);
    }
});
