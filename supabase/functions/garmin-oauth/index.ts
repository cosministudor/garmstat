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
        if (req.method !== "POST") return json({ error: "POST required" }, 405);

        const body = await req.json().catch(() => ({}));
        const action = typeof body.action === "string" ? body.action : "start";
        const user = await authenticatedUser(req);
        const admin = adminClient();
        const apiKey = Deno.env.get("GARMIN_PERSONAL_API_KEY")?.trim();

        if (!apiKey) return json({ error: "GARMIN_PERSONAL_API_KEY is not configured" }, 503);

        const baseUrl = "https://personal.connectapi.garmin.com";

        async function obtainBearerToken() {
            const response = await fetch(`${baseUrl}/personalapitoken-service/personal-api/personal-api-key/token`, {
                method: "POST",
                headers: {
                    Accept: "*/*",
                    Authorization: `ApiKey ${apiKey}`,
                },
            });
            if (!response.ok) {
                throw new Error(`Garmin Personal API token exchange failed (${response.status})`);
            }
            const token = (await response.text()).trim();
            if (!token) throw new Error("Garmin returned an empty bearer token");
            return token;
        }

        if (action === "start") {
            const bearerToken = await obtainBearerToken();
            if (!bearerToken) throw new Error("Unable to obtain Garmin bearer token");

            const { error: upsertError } = await admin
                .from("garmin_connections")
                .upsert({
                    user_id: user.id,
                    provider: "garmin_personal",
                    status: "connected",
                    last_sync_at: null,
                }, { onConflict: "user_id,provider" });
            if (upsertError) throw upsertError;

            return json({ status: "connected" });
        }

        if (action === "sync") {
            const bearerToken = await obtainBearerToken();
            const endDate = new Date();
            const startDate = new Date(endDate);
            startDate.setUTCDate(startDate.getUTCDate() - 30);
            const iso = (date: Date) => date.toISOString().slice(0, 10);
            const params = new URLSearchParams({
                start: "0",
                limit: "50",
                startDate: iso(startDate),
                endDate: iso(endDate),
            });

            const response = await fetch(
                `${baseUrl}/activitylist-service/activities/search/activities?${params}`,
                { headers: { Accept: "application/json", Authorization: `Bearer ${bearerToken}` } },
            );
            if (!response.ok) {
                throw new Error(`Garmin activity request failed (${response.status})`);
            }

            const payload = await response.json();
            const activities = Array.isArray(payload)
                ? payload
                : payload.activities ?? payload.activityList ?? payload.records ?? [];

            const rows = activities.flatMap((activity: Record<string, unknown>) => {
                const externalId = activity.activityId ?? activity.id;
                const startedAt = activity.startTimeGMT ?? activity.startTimeLocal ?? activity.activityDate ?? activity.date;
                if (externalId == null || startedAt == null) return [];

                const activityType = activity.activityType;
                const sport = typeof activityType === "string"
                    ? activityType
                    : typeof activityType === "object" && activityType !== null
                        ? String((activityType as Record<string, unknown>).key ?? (activityType as Record<string, unknown>).typeKey ?? "Other")
                        : String(activity.activityTypeKey ?? "Other");

                const duration = Number(activity.duration ?? activity.elapsedDuration ?? activity.durationSeconds ?? 0);
                const distance = activity.distance == null ? null : Number(activity.distance);
                const calories = activity.calories == null ? null : Number(activity.calories);
                const heartRate = activity.averageHR ?? activity.avgHeartRate ?? activity.averageHeartRate;

                return [{
                    user_id: user.id,
                    source: "garmin",
                    external_activity_id: String(externalId),
                    sport,
                    name: String(activity.activityName ?? activity.title ?? activity.name ?? "Garmin activity"),
                    started_at: new Date(String(startedAt)).toISOString(),
                    duration_seconds: Number.isFinite(duration) ? Math.round(duration) : 0,
                    distance_m: distance == null || !Number.isFinite(distance) ? null : distance,
                    calories: calories == null || !Number.isFinite(calories) ? null : Math.round(calories),
                    avg_heart_rate: heartRate == null ? null : Math.round(Number(heartRate)),
                    raw_summary: activity,
                }];
            });

            if (rows.length) {
                const { error: upsertError } = await admin
                    .from("activities")
                    .upsert(rows, { onConflict: "user_id,source,external_activity_id" });
                if (upsertError) throw upsertError;
            }

            const syncedAt = new Date().toISOString();
            const { error: connectionError } = await admin
                .from("garmin_connections")
                .upsert({
                    user_id: user.id,
                    provider: "garmin_personal",
                    status: "connected",
                    last_sync_at: syncedAt,
                }, { onConflict: "user_id,provider" });
            if (connectionError) throw connectionError;

            return json({ status: "connected", synced: rows.length });
        }

        return json({ error: "Unknown action" }, 400);
    } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Garmin Personal API failed" }, 400);
    }
});
