import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type Permissions = {
  can_view_calendar: boolean;
  can_manage_programs: boolean;
  can_manage_team: boolean;
};

type PermissionUpdate = {
  memberId: string;
  permissions: Permissions;
};

const memberColumns =
  "id, user_id, name, email, role, color, can_view_calendar, can_manage_programs, can_manage_team";

function isPermissionUpdate(value: unknown): value is PermissionUpdate {
  if (!value || typeof value !== "object") return false;
  const input = value as Partial<PermissionUpdate>;
  const permissions = input.permissions;
  return (
    typeof input.memberId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      input.memberId,
    ) &&
    Boolean(permissions) &&
    typeof permissions?.can_view_calendar === "boolean" &&
    typeof permissions.can_manage_programs === "boolean" &&
    typeof permissions.can_manage_team === "boolean"
  );
}

export async function PATCH(request: NextRequest) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!siteUrl || !supabaseUrl || !publishableKey || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Kullanıcı yetkilerini değiştirmek için sunucu Supabase ayarları eksik." },
      { status: 500 },
    );
  }

  let trustedOrigin: string;
  try {
    trustedOrigin = new URL(siteUrl).origin;
  } catch {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_SITE_URL geçerli bir URL olmalı." },
      { status: 500 },
    );
  }

  if (request.headers.get("origin") !== trustedOrigin) {
    return NextResponse.json({ error: "İstek kaynağı doğrulanamadı." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "İstek gövdesi geçerli JSON olmalı." }, { status: 400 });
  }

  if (!isPermissionUpdate(body)) {
    return NextResponse.json(
      { error: "Üye kimliği ve geçerli yetkiler gerekli." },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Yetkileri değiştirmek için giriş yapmalısın." }, { status: 401 });
  }

  const { data: manager, error: managerError } = await supabase
    .from("team_members")
    .select("team_id, role, can_manage_team")
    .eq("user_id", user.id)
    .maybeSingle();

  if (managerError) {
    return NextResponse.json(
      { error: `Yetkiler doğrulanamadı: ${managerError.message}` },
      { status: 500 },
    );
  }

  if (
    !manager ||
    (manager.role !== "owner" && !manager.can_manage_team)
  ) {
    return NextResponse.json(
      { error: "Kullanıcı yetkilerini değiştirme iznin yok." },
      { status: 403 },
    );
  }

  const admin = createSupabaseAdminClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  const { data: member, error: memberError } = await admin
    .from("team_members")
    .update(body.permissions)
    .eq("id", body.memberId)
    .eq("team_id", manager.team_id)
    .eq("role", "member")
    .neq("user_id", user.id)
    .select(memberColumns)
    .maybeSingle();

  if (memberError) {
    return NextResponse.json(
      { error: `Kullanıcı yetkileri güncellenemedi: ${memberError.message}` },
      { status: 500 },
    );
  }

  if (!member) {
    return NextResponse.json(
      { error: "Kullanıcı bulunamadı veya kendi yetkilerini değiştiremezsin." },
      { status: 404 },
    );
  }

  return NextResponse.json({ member });
}
