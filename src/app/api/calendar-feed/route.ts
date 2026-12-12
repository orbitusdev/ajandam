import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  createCalendarFeedToken,
  decryptCalendarFeedToken,
  encryptCalendarFeedToken,
  hashCalendarFeedToken,
} from "@/lib/calendar-feed";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const noStoreHeaders = { "Cache-Control": "no-store, max-age=0" };

type ManagerResult =
  | { error: string; status: 401 | 403 | 500 }
  | {
      error: null;
      member: { team_id: string; role: string; can_manage_team: boolean };
    };

function jsonResponse(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStoreHeaders });
}

function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return {
      error: "Takvim bağlantısı yönetimi için sunucu Supabase ayarları eksik.",
      client: null,
    };
  }

  return {
    error: null,
    client: createSupabaseAdminClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  };
}

async function getManager(): Promise<ManagerResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Takvim bağlantısını yönetmek için giriş yapmalısın.", status: 401 as const };
  }

  const { data: member, error: memberError } = await supabase
    .from("team_members")
    .select("team_id, role, can_manage_team")
    .eq("user_id", user.id)
    .maybeSingle();

  if (memberError) {
    console.error("Calendar feed manager lookup failed:", memberError);
    return { error: "Kullanıcı yetkileri doğrulanamadı.", status: 500 as const };
  }
  if (!member || (member.role !== "owner" && !member.can_manage_team)) {
    return { error: "Takvim bağlantısını yönetme iznin yok.", status: 403 as const };
  }

  return { error: null, member };
}

function hasTrustedOrigin(request: NextRequest) {
  const siteOrigin = getSiteOrigin();
  return siteOrigin !== null && request.headers.get("origin") === siteOrigin;
}

function getSiteOrigin() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) return null;

  try {
    return new URL(siteUrl).origin;
  } catch {
    return null;
  }
}

export async function GET() {
  const siteOrigin = getSiteOrigin();
  if (!siteOrigin) {
    return jsonResponse({ error: "NEXT_PUBLIC_SITE_URL geçerli bir URL olmalı." }, 500);
  }

  const manager = await getManager();
  if (!("member" in manager)) {
    return jsonResponse({ error: manager.error }, manager.status);
  }

  const encryptionKey = process.env.CALENDAR_FEED_ENCRYPTION_KEY;
  if (!encryptionKey) {
    return jsonResponse(
      { error: "Takvim bağlantısı için CALENDAR_FEED_ENCRYPTION_KEY ayarı eksik." },
      500,
    );
  }

  const adminResult = createAdminClient();
  if (adminResult.error || !adminResult.client) {
    return jsonResponse({ error: adminResult.error }, 500);
  }

  const { data: feed, error } = await adminResult.client
    .from("team_calendar_feeds")
    .select("token_ciphertext, is_active")
    .eq("team_id", manager.member.team_id)
    .maybeSingle();

  if (error) {
    console.error("Calendar feed lookup failed:", error);
    return jsonResponse({ error: "Takvim bağlantısı yüklenemedi." }, 500);
  }

  if (!feed?.is_active || !feed.token_ciphertext) {
    return jsonResponse({ enabled: false, feedUrl: null });
  }

  try {
    const token = decryptCalendarFeedToken(feed.token_ciphertext);
    return jsonResponse({
      enabled: true,
      feedUrl: new URL(`/api/calendar-feed/${token}`, siteOrigin).toString(),
    });
  } catch (error) {
    console.error("Calendar feed token could not be decrypted:", error);
    return jsonResponse({ error: "Takvim bağlantısı çözümlenemedi." }, 500);
  }
}

export async function POST(request: NextRequest) {
  const siteOrigin = getSiteOrigin();
  if (!siteOrigin) {
    return jsonResponse({ error: "NEXT_PUBLIC_SITE_URL geçerli bir URL olmalı." }, 500);
  }
  if (!hasTrustedOrigin(request)) {
    return jsonResponse({ error: "İstek kaynağı doğrulanamadı." }, 403);
  }

  const manager = await getManager();
  if (!("member" in manager)) {
    return jsonResponse({ error: manager.error }, manager.status);
  }

  if (!process.env.CALENDAR_FEED_ENCRYPTION_KEY) {
    return jsonResponse(
      { error: "Takvim bağlantısı için CALENDAR_FEED_ENCRYPTION_KEY ayarı eksik." },
      500,
    );
  }

  const adminResult = createAdminClient();
  if (adminResult.error || !adminResult.client) {
    return jsonResponse({ error: adminResult.error }, 500);
  }

  const token = createCalendarFeedToken();
  let tokenCiphertext: string;
  try {
    tokenCiphertext = encryptCalendarFeedToken(token);
  } catch (error) {
    console.error("Calendar feed token encryption failed:", error);
    return jsonResponse({ error: "Takvim bağlantısı şifrelenemedi." }, 500);
  }

  const { error } = await adminResult.client.from("team_calendar_feeds").upsert(
    {
      team_id: manager.member.team_id,
      token_hash: hashCalendarFeedToken(token),
      token_ciphertext: tokenCiphertext,
      is_active: true,
    },
    { onConflict: "team_id" },
  );

  if (error) {
    console.error("Calendar feed creation failed:", error);
    return jsonResponse({ error: "Takvim bağlantısı oluşturulamadı." }, 500);
  }

  return jsonResponse({
    enabled: true,
    feedUrl: new URL(`/api/calendar-feed/${token}`, siteOrigin).toString(),
  });
}

export async function DELETE(request: NextRequest) {
  if (!getSiteOrigin()) {
    return jsonResponse({ error: "NEXT_PUBLIC_SITE_URL geçerli bir URL olmalı." }, 500);
  }
  if (!hasTrustedOrigin(request)) {
    return jsonResponse({ error: "İstek kaynağı doğrulanamadı." }, 403);
  }

  const manager = await getManager();
  if (!("member" in manager)) {
    return jsonResponse({ error: manager.error }, manager.status);
  }

  const adminResult = createAdminClient();
  if (adminResult.error || !adminResult.client) {
    return jsonResponse({ error: adminResult.error }, 500);
  }

  const { error } = await adminResult.client
    .from("team_calendar_feeds")
    .update({ token_hash: null, token_ciphertext: null, is_active: false })
    .eq("team_id", manager.member.team_id);

  if (error) {
    console.error("Calendar feed revocation failed:", error);
    return jsonResponse({ error: "Takvim bağlantısı iptal edilemedi." }, 500);
  }

  return jsonResponse({ enabled: false, feedUrl: null });
}
