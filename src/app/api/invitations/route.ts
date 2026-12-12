import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type Permissions = {
  can_view_calendar: boolean;
  can_manage_programs: boolean;
  can_manage_team: boolean;
};

type InvitationInput = {
  name: string;
  email: string;
  permissions: Permissions;
};

const memberColumns =
  "id, user_id, name, email, role, color, can_view_calendar, can_manage_programs, can_manage_team";

function isInvitationInput(value: unknown): value is InvitationInput {
  if (!value || typeof value !== "object") return false;
  const input = value as Partial<InvitationInput>;
  const permissions = input.permissions;
  return (
    typeof input.name === "string" &&
    input.name.trim().length > 0 &&
    input.name.trim().length <= 80 &&
    typeof input.email === "string" &&
    input.email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) &&
    Boolean(permissions) &&
    typeof permissions?.can_view_calendar === "boolean" &&
    typeof permissions.can_manage_programs === "boolean" &&
    typeof permissions.can_manage_team === "boolean" &&
    (permissions.can_view_calendar ||
      permissions.can_manage_programs ||
      permissions.can_manage_team)
  );
}

export async function POST(request: NextRequest) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!siteUrl || !supabaseUrl || !publishableKey || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Davet göndermek için sunucu Supabase ayarları eksik." },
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

  if (!isInvitationInput(body)) {
    return NextResponse.json(
      { error: "Ad, e-posta ve en az bir erişim yetkisi gerekli." },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Davet göndermek için giriş yapmalısın." }, { status: 401 });
  }

  const { data: inviter, error: inviterError } = await supabase
    .from("team_members")
    .select("id, team_id, role, can_manage_team")
    .eq("user_id", user.id)
    .maybeSingle();

  if (inviterError) {
    return NextResponse.json(
      { error: `Yetkiler doğrulanamadı: ${inviterError.message}` },
      { status: 500 },
    );
  }

  if (
    !inviter ||
    (inviter.role !== "owner" && !inviter.can_manage_team)
  ) {
    return NextResponse.json(
      { error: "Kullanıcı davet etme yetkin yok." },
      { status: 403 },
    );
  }

  const admin = createSupabaseAdminClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  const email = body.email.trim().toLowerCase();
  const { data: existingMember, error: existingMemberError } = await supabase
    .from("team_members")
    .select("id, user_id")
    .eq("team_id", inviter.team_id)
    .eq("email", email)
    .maybeSingle();

  if (existingMemberError) {
    return NextResponse.json(
      { error: `Kullanıcı kaydı doğrulanamadı: ${existingMemberError.message}` },
      { status: 500 },
    );
  }

  if (existingMember?.user_id) {
    return NextResponse.json(
      { error: "Bu e-posta adresiyle ilişkili bir kullanıcı hesabı zaten var." },
      { status: 409 },
    );
  }

  const redirectUrl = new URL("/auth/callback", siteUrl);
  redirectUrl.searchParams.set("next", "/invite/accept");
  const invitationId = crypto.randomUUID();
  const { data: inviteData, error: inviteError } =
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: redirectUrl.toString(),
      data: {
        full_name: body.name.trim(),
        invitation_id: invitationId,
      },
    });

  if (inviteError) {
    return NextResponse.json(
      { error: `Davet e-postası gönderilemedi: ${inviteError.message}` },
      { status: 400 },
    );
  }

  const invitedUser = inviteData.user;
  if (!invitedUser) {
    return NextResponse.json(
      { error: "Supabase davet edilen kullanıcıyı döndürmedi." },
      { status: 502 },
    );
  }

  const memberValues = {
    user_id: invitedUser.id,
    name: body.name.trim(),
    email,
    role: "member",
    color: "#5d6cdb",
    ...body.permissions,
  };
  const memberQuery = existingMember
    ? supabase
        .from("team_members")
        .update(memberValues)
        .eq("id", existingMember.id)
    : supabase.from("team_members").insert({
        ...memberValues,
        team_id: inviter.team_id,
      });
  const { data: member, error: memberError } = await memberQuery
    .select(memberColumns)
    .single();

  if (memberError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(invitedUser.id);
    const cleanupMessage = cleanupError
      ? ` Supabase hesabı temizlenemedi: ${cleanupError.message}`
      : "";
    return NextResponse.json(
      { error: `Davet kaydı tamamlanamadı: ${memberError.message}.${cleanupMessage}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ member }, { status: existingMember ? 200 : 201 });
}
