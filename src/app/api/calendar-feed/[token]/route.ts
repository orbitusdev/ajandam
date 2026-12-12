import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  createCalendarFeed,
  hashCalendarFeedToken,
  type CalendarFeedProgram,
} from "@/lib/calendar-feed";

const unavailableResponse = () =>
  new Response("Takvim bağlantısı bulunamadı.", {
    status: 404,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return unavailableResponse();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Calendar feed is unavailable because server Supabase settings are missing.");
    return new Response("Takvim şu anda kullanılamıyor.", {
      status: 500,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  const admin = createSupabaseAdminClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: feed, error: feedError } = await admin
    .from("team_calendar_feeds")
    .select("team_id")
    .eq("token_hash", hashCalendarFeedToken(token))
    .eq("is_active", true)
    .maybeSingle();

  if (feedError) {
    console.error("Calendar feed token lookup failed:", feedError);
    return new Response("Takvim şu anda kullanılamıyor.", {
      status: 500,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }
  if (!feed) return unavailableResponse();

  const [{ data: programs, error: programsError }, { data: labels, error: labelsError }] =
    await Promise.all([
      admin
        .from("programs")
        .select(
          "id, title, program_date, start_time, end_time, related_person, label_ids, updated_at",
        )
        .eq("team_id", feed.team_id)
        .order("program_date")
        .order("start_time"),
      admin
        .from("program_labels")
        .select("id, name")
        .eq("team_id", feed.team_id),
    ]);

  if (programsError || labelsError) {
    console.error("Calendar feed content lookup failed:", programsError ?? labelsError);
    return new Response("Takvim şu anda kullanılamıyor.", {
      status: 500,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  const labelsById = new Map((labels ?? []).map((label) => [label.id, label.name]));
  const feedPrograms: CalendarFeedProgram[] = (programs ?? []).map((program) => {
    const labelIds: string[] = Array.isArray(program.label_ids)
      ? program.label_ids.filter(
          (labelId: unknown): labelId is string => typeof labelId === "string",
        )
      : [];
    return {
      ...program,
      program_date: String(program.program_date).slice(0, 10),
      start_time: String(program.start_time),
      end_time: String(program.end_time),
      label_name:
        labelIds
          .map((labelId) => labelsById.get(labelId))
          .filter((name): name is string => Boolean(name))
          .join(", ") || null,
    };
  });

  try {
    const calendar = createCalendarFeed(feedPrograms);
    return new Response(calendar, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "Content-Disposition": 'inline; filename="ajandam.ics"',
        "Content-Type": "text/calendar; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (error) {
    console.error("Calendar feed formatting failed:", error);
    return NextResponse.json(
      { error: "Takvim içeriği oluşturulamadı." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
