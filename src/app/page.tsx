"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Link2,
  LogOut,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type FormEvent,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

type Permissions = {
  can_view_calendar: boolean;
  can_manage_programs: boolean;
  can_manage_team: boolean;
};

type TeamMember = Permissions & {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  role: "owner" | "member";
  color: string;
};

type CalendarProgram = {
  id: string;
  title: string;
  program_date: string;
  start_time: string;
  end_time: string;
  related_person: string | null;
  label_ids: string[];
  created_by: string | null;
};

type ProgramLabel = {
  id: string;
  name: string;
  sort_order: number;
};

type ProgramCardStyle = CSSProperties & {
  "--program-color": string;
};

const MEMBERS_STORAGE_KEY = "ajandam-team-members";
const PROGRAMS_STORAGE_KEY = "ajandam-programs";
const LABELS_STORAGE_KEY = "ajandam-program-labels";
const CALENDAR_VIEW_STORAGE_KEY = "ajandam-calendar-view";
const CALENDAR_VIEW_PREFERENCES_EVENT = "ajandam-calendar-view-preferences-change";
const SIDEBAR_PREFERENCES_EVENT = "ajandam-sidebar-preferences-change";
const memberColors = ["#5d6cdb", "#e49357", "#46a38a", "#ce7195", "#83934e"];
const initialLabels: ProgramLabel[] = Array.from({ length: 10 }, (_, index) => ({
  id: `demo-label-${index + 1}`,
  name: `${index + 1}.Ders`,
  sort_order: index + 1,
}));
const ownerPermissions: Permissions = {
  can_view_calendar: true,
  can_manage_programs: true,
  can_manage_team: true,
};
const defaultInvitePermissions: Permissions = {
  can_view_calendar: true,
  can_manage_programs: false,
  can_manage_team: false,
};
const noPermissions: Permissions = {
  can_view_calendar: false,
  can_manage_programs: false,
  can_manage_team: false,
};
const initialMembers: TeamMember[] = [
  {
    id: "demo-1",
    user_id: "demo-owner",
    name: "Deniz Arslan",
    email: "deniz@ornek.com",
    role: "owner",
    color: memberColors[0],
    ...ownerPermissions,
  },
  {
    id: "demo-2",
    user_id: null,
    name: "Mert Yılmaz",
    email: "mert@ornek.com",
    role: "member",
    color: memberColors[1],
    ...defaultInvitePermissions,
  },
  {
    id: "demo-3",
    user_id: null,
    name: "Ece Demir",
    email: "ece@ornek.com",
    role: "member",
    color: memberColors[2],
    ...defaultInvitePermissions,
  },
  {
    id: "demo-4",
    user_id: null,
    name: "Can Kaya",
    email: "can@ornek.com",
    role: "member",
    color: memberColors[3],
    ...defaultInvitePermissions,
  },
];

type SidebarSection = "users" | "labels";

function sidebarSectionStorageKey(section: SidebarSection) {
  return `ajandam-sidebar-${section}-open`;
}

function subscribeToSidebarPreferences(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(SIDEBAR_PREFERENCES_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(SIDEBAR_PREFERENCES_EVENT, onStoreChange);
  };
}

function readSidebarPreference(section: SidebarSection) {
  const storedValue = window.localStorage.getItem(
    sidebarSectionStorageKey(section),
  );
  return storedValue === null || storedValue === "true";
}

function useSidebarPreference(section: SidebarSection) {
  const getSnapshot = useCallback(
    () => readSidebarPreference(section),
    [section],
  );
  return useSyncExternalStore(subscribeToSidebarPreferences, getSnapshot, () => true);
}

function saveSidebarPreference(section: SidebarSection, isOpen: boolean) {
  window.localStorage.setItem(
    sidebarSectionStorageKey(section),
    String(isOpen),
  );
  window.dispatchEvent(new Event(SIDEBAR_PREFERENCES_EVENT));
}

function subscribeToCalendarView(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(CALENDAR_VIEW_PREFERENCES_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(CALENDAR_VIEW_PREFERENCES_EVENT, onStoreChange);
  };
}

function readCalendarView(): "week" | "month" {
  return window.localStorage.getItem(CALENDAR_VIEW_STORAGE_KEY) === "month"
    ? "month"
    : "week";
}

function saveCalendarView(view: "week" | "month") {
  window.localStorage.setItem(CALENDAR_VIEW_STORAGE_KEY, view);
  window.dispatchEvent(new Event(CALENDAR_VIEW_PREFERENCES_EVENT));
}

function getWeekStart(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() + (day === 0 ? -6 : 1 - day));
  result.setHours(0, 0, 0, 0);
  return result;
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isPermissions(value: unknown): value is Permissions {
  if (!value || typeof value !== "object") return false;
  const permissions = value as Partial<Permissions>;
  return (
    typeof permissions.can_view_calendar === "boolean" &&
    typeof permissions.can_manage_programs === "boolean" &&
    typeof permissions.can_manage_team === "boolean"
  );
}

function isTeamMember(value: unknown): value is TeamMember {
  if (!value || typeof value !== "object") return false;
  const member = value as Partial<TeamMember>;
  return (
    typeof member.id === "string" &&
    (typeof member.user_id === "string" || member.user_id === null) &&
    typeof member.name === "string" &&
    typeof member.email === "string" &&
    (member.role === "owner" || member.role === "member") &&
    typeof member.color === "string" &&
    isPermissions(member)
  );
}

function isCalendarProgram(value: unknown): value is CalendarProgram {
  if (!value || typeof value !== "object") return false;
  const program = value as Partial<CalendarProgram> & {
    label_id?: string | null;
  };
  return (
    typeof program.id === "string" &&
    typeof program.title === "string" &&
    typeof program.program_date === "string" &&
    typeof program.start_time === "string" &&
    typeof program.end_time === "string" &&
    (typeof program.related_person === "string" ||
      program.related_person === null) &&
    (Array.isArray(program.label_ids)
      ? program.label_ids.every((id) => typeof id === "string")
      : typeof program.label_id === "string" ||
        program.label_id === null ||
        program.label_id === undefined) &&
    (typeof program.created_by === "string" ||
      program.created_by === null ||
      program.created_by === undefined)
  );
}

function isProgramLabel(value: unknown): value is ProgramLabel {
  if (!value || typeof value !== "object") return false;
  const label = value as Partial<ProgramLabel>;
  return (
    typeof label.id === "string" &&
    typeof label.name === "string" &&
    typeof label.sort_order === "number"
  );
}

function readDemoData() {
  if (isSupabaseConfigured) {
    return { members: [], programs: [], labels: [], error: null };
  }
  if (typeof window === "undefined") {
    return {
      members: initialMembers,
      programs: null,
      labels: initialLabels,
      error: null,
    };
  }

  try {
    const storedMembers = window.localStorage.getItem(MEMBERS_STORAGE_KEY);
    const storedPrograms = window.localStorage.getItem(PROGRAMS_STORAGE_KEY);
    const storedLabels = window.localStorage.getItem(LABELS_STORAGE_KEY);
    const parsedMembers: unknown = storedMembers
      ? JSON.parse(storedMembers)
      : initialMembers;
    const parsedPrograms: unknown = storedPrograms
      ? JSON.parse(storedPrograms)
      : null;
    const parsedLabels: unknown = storedLabels
      ? JSON.parse(storedLabels)
      : initialLabels;

    if (
      Array.isArray(parsedMembers) &&
      parsedMembers.every(isTeamMember) &&
      (parsedPrograms === null ||
        (Array.isArray(parsedPrograms) &&
          parsedPrograms.every(isCalendarProgram))) &&
      Array.isArray(parsedLabels) &&
      parsedLabels.every(isProgramLabel)
    ) {
      return {
        members: parsedMembers,
        programs: parsedPrograms?.map((program) => ({
          ...program,
          label_ids:
            program.label_ids ??
            ("label_id" in program && program.label_id
              ? [program.label_id]
              : []),
          created_by: program.created_by ?? "demo-1",
        })) ?? null,
        labels: parsedLabels,
        error: null,
      };
    }

    return {
      members: initialMembers,
      programs: null,
      labels: initialLabels,
      error: "Tarayıcıdaki kayıtlı veriler geçersiz; örnek veriler gösteriliyor.",
    };
  } catch {
    return {
      members: initialMembers,
      programs: null,
      labels: initialLabels,
      error: "Tarayıcıdaki kayıtlı veriler okunamadı.",
    };
  }
}

function makeDemoPrograms(weekStart: Date): CalendarProgram[] {
  const entries = [
    { day: 0, title: "Haftalık planlama", start: "09:30", end: "10:30", person: "Deniz", label: 1, creator: "demo-1" },
    { day: 0, title: "Ürün çekimi", start: "13:00", end: "15:00", person: "Ece Demir", label: 2, creator: "demo-3" },
    { day: 1, title: "Müşteri görüşmesi", start: "10:00", end: "11:00", person: "Merve Hanım", label: 1, creator: "demo-2" },
    { day: 2, title: "Tasarım değerlendirme", start: "11:00", end: "12:30", person: "Can Kaya", label: 3, creator: "demo-4" },
    { day: 3, title: "Kampanya çekimi", start: "14:00", end: "16:00", person: "", label: 2, creator: "demo-3" },
    { day: 4, title: "İçerik planı", start: "09:00", end: "10:00", person: "Ajans ekibi", label: 1, creator: "demo-1" },
  ];

  return entries.map((entry) => {
    const date = new Date(weekStart);
    date.setDate(weekStart.getDate() + entry.day);
    return {
      id: crypto.randomUUID(),
      title: entry.title,
      program_date: toDateKey(date),
      start_time: entry.start,
      end_time: entry.end,
      related_person: entry.person || null,
      label_ids: [`demo-label-${entry.label}`],
      created_by: entry.creator,
    };
  });
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("tr-TR") ?? "")
    .join("");
}

function formatTime(time: string) {
  return time.slice(0, 5);
}

function MemberAvatar({ member }: { member: TeamMember }) {
  return (
    <span
      className="member-avatar"
      style={{ backgroundColor: `${member.color}1A`, color: member.color }}
      aria-hidden="true"
    >
      {initials(member.name)}
    </span>
  );
}

export default function Home() {
  const router = useRouter();
  const usersSectionOpen = useSidebarPreference("users");
  const labelsSectionOpen = useSidebarPreference("labels");
  const [initialData] = useState(readDemoData);
  const [members, setMembers] = useState<TeamMember[]>(initialData.members);
  const [programs, setPrograms] = useState<CalendarProgram[]>(
    initialData.programs ?? [],
  );
  const [labels, setLabels] = useState<ProgramLabel[]>(initialData.labels);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [adminName, setAdminName] = useState("Deniz Arslan");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentPermissions, setCurrentPermissions] =
    useState<Permissions>(noPermissions);
  const [isDemo, setIsDemo] = useState(!isSupabaseConfigured);
  const [isReady, setIsReady] = useState(false);
  const [activeView, setActiveView] = useState<"calendar" | "team">("calendar");
  const [calendarDate, setCalendarDate] = useState<Date | null>(null);
  const calendarView = useSyncExternalStore(
    subscribeToCalendarView,
    readCalendarView,
    () => "week",
  );
  const [todayDateKey, setTodayDateKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<
    "invite" | "permissions" | "program" | "label" | "feed" | null
  >(null);
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<CalendarProgram | null>(
    null,
  );
  const [selectedLabel, setSelectedLabel] = useState<ProgramLabel | null>(null);
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [selectedCreator, setSelectedCreator] = useState<TeamMember | null>(null);
  const [programTitle, setProgramTitle] = useState("");
  const [programDate, setProgramDate] = useState("");
  const [programStart, setProgramStart] = useState("09:00");
  const [programEnd, setProgramEnd] = useState("10:00");
  const [relatedPerson, setRelatedPerson] = useState("");
  const [programLabelIds, setProgramLabelIds] = useState<string[]>([]);
  const [labelName, setLabelName] = useState("");
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [invitePermissions, setInvitePermissions] =
    useState<Permissions>(defaultInvitePermissions);
  const [permissionForm, setPermissionForm] =
    useState<Permissions>(defaultInvitePermissions);
  const [isSaving, setIsSaving] = useState(false);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedEnabled, setFeedEnabled] = useState(false);
  const [feedUrl, setFeedUrl] = useState<string | null>(null);
  const [feedCopied, setFeedCopied] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialData.error,
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const canViewCalendar =
    isDemo ||
    currentPermissions.can_view_calendar ||
    currentPermissions.can_manage_programs;
  const canManagePrograms =
    isDemo || currentPermissions.can_manage_programs;
  const canManageTeam = isDemo || currentPermissions.can_manage_team;

  async function openCalendarFeed() {
    setModal("feed");
    setFeedLoading(true);
    setFeedEnabled(false);
    setFeedCopied(false);
    setFeedError(null);
    setFeedUrl(null);

    try {
      const response = await fetch("/api/calendar-feed");
      const result = (await response.json()) as {
        enabled?: boolean;
        feedUrl?: string | null;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Takvim bağlantısı yüklenemedi.");
      }

      setFeedEnabled(Boolean(result.enabled));
      setFeedUrl(result.feedUrl ?? null);
    } catch (error) {
      setFeedError(
        error instanceof Error ? error.message : "Takvim bağlantısı yüklenemedi.",
      );
    } finally {
      setFeedLoading(false);
    }
  }

  async function createCalendarFeedLink() {
    setIsSaving(true);
    setFeedCopied(false);
    setFeedError(null);

    try {
      const response = await fetch("/api/calendar-feed", { method: "POST" });
      const result = (await response.json()) as {
        enabled?: boolean;
        feedUrl?: string | null;
        error?: string;
      };
      if (!response.ok || !result.feedUrl) {
        throw new Error(result.error ?? "Takvim bağlantısı oluşturulamadı.");
      }

      setFeedEnabled(true);
      setFeedUrl(result.feedUrl);
    } catch (error) {
      setFeedError(
        error instanceof Error ? error.message : "Takvim bağlantısı oluşturulamadı.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function revokeCalendarFeedLink() {
    setIsSaving(true);
    setFeedCopied(false);
    setFeedError(null);

    try {
      const response = await fetch("/api/calendar-feed", { method: "DELETE" });
      const result = (await response.json()) as {
        enabled?: boolean;
        feedUrl?: string | null;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Takvim bağlantısı iptal edilemedi.");
      }

      setFeedEnabled(false);
      setFeedUrl(null);
    } catch (error) {
      setFeedError(
        error instanceof Error ? error.message : "Takvim bağlantısı iptal edilemedi.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function copyCalendarFeedLink() {
    if (!feedUrl) return;
    try {
      await navigator.clipboard.writeText(feedUrl);
      setFeedCopied(true);
      setFeedError(null);
    } catch {
      setFeedError("Bağlantı panoya kopyalanamadı. URL'yi seçip kopyalayabilirsin.");
    }
  }

  useEffect(() => {
    startTransition(() => {
      const today = new Date();
      const currentWeek = getWeekStart(today);
      setCalendarDate(today);
      setTodayDateKey(toDateKey(today));
      if (!isSupabaseConfigured) {
        if (initialData.programs === null) {
          setPrograms(makeDemoPrograms(currentWeek));
        }
        setIsReady(true);
      }
    });
  }, [initialData.programs]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const loadAccount = async () => {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) {
        setErrorMessage(`Oturum doğrulanamadı: ${authError.message}`);
        setIsReady(true);
        return;
      }
      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: member, error: memberError } = await supabase
        .from("team_members")
        .select(
          "id, team_id, user_id, name, email, role, color, can_view_calendar, can_manage_programs, can_manage_team",
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (memberError) {
        setErrorMessage(`Hesap bilgileri yüklenemedi: ${memberError.message}`);
        setIsReady(true);
        return;
      }
      if (!member) {
        setErrorMessage(
          "Bu hesap bir ekibe bağlı değil. Takvim yöneticisinden yeni davet iste.",
        );
        setIsReady(true);
        return;
      }

      const permissions =
        member.role === "owner"
          ? ownerPermissions
          : {
              can_view_calendar: member.can_view_calendar,
              can_manage_programs: member.can_manage_programs,
              can_manage_team: member.can_manage_team,
            };
      const canAccessCalendar =
        permissions.can_view_calendar || permissions.can_manage_programs;

      if (!canAccessCalendar && !permissions.can_manage_team) {
        setErrorMessage("Bu hesaba takvim veya kullanıcı yönetimi yetkisi verilmemiş.");
        setIsReady(true);
        return;
      }

      setCurrentUserId(user.id);
      setCurrentPermissions(permissions);
      setAdminName(member.name);
      setTeamId(member.team_id);
      setActiveView(canAccessCalendar ? "calendar" : "team");

      let loadedMembers: TeamMember[] = [member];
      if (permissions.can_manage_team) {
        const { data, error } = await supabase
          .from("team_members")
          .select(
            "id, user_id, name, email, role, color, can_view_calendar, can_manage_programs, can_manage_team",
          )
          .eq("team_id", member.team_id)
          .order("created_at");

        if (error) {
          setErrorMessage(`Kullanıcılar yüklenemedi: ${error.message}`);
          setIsReady(true);
          return;
        }
        loadedMembers = data ?? [];
      }

      let loadedLabels: ProgramLabel[] = [];
      if (canAccessCalendar) {
        const { data, error } = await supabase
          .from("program_labels")
          .select("id, name, sort_order")
          .eq("team_id", member.team_id)
          .order("sort_order")
          .order("name");

        if (error) {
          setErrorMessage(`Etiketler yüklenemedi: ${error.message}`);
          setIsReady(true);
          return;
        }
        loadedLabels = data ?? [];
      }

      let loadedPrograms: CalendarProgram[] = [];
      if (canAccessCalendar) {
        const { data, error } = await supabase
          .from("programs")
          .select("id, title, program_date, start_time, end_time, related_person, label_ids, created_by")
          .eq("team_id", member.team_id)
          .order("program_date")
          .order("start_time");

        if (error) {
          setErrorMessage(`Programlar yüklenemedi: ${error.message}`);
          setIsReady(true);
          return;
        }
        loadedPrograms = (data ?? []).map((program) => ({
          ...program,
          program_date: String(program.program_date).slice(0, 10),
          start_time: formatTime(program.start_time),
          end_time: formatTime(program.end_time),
        }));
      }

      setMembers(loadedMembers);
      setLabels(loadedLabels);
      setPrograms(loadedPrograms);
      setIsDemo(false);
      setIsReady(true);
    };

    void loadAccount();
  }, [router]);

  useEffect(() => {
    if (!isReady || !isDemo) return;
    localStorage.setItem(MEMBERS_STORAGE_KEY, JSON.stringify(members));
    localStorage.setItem(PROGRAMS_STORAGE_KEY, JSON.stringify(programs));
    localStorage.setItem(LABELS_STORAGE_KEY, JSON.stringify(labels));
  }, [isDemo, isReady, labels, members, programs]);

  const weekDays = useMemo(() => {
    if (!calendarDate) return [];
    const weekStart = getWeekStart(calendarDate);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      return date;
    });
  }, [calendarDate]);

  const monthDays = useMemo(() => {
    if (!calendarDate) return [];
    const monthStart = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      1,
    );
    const gridStart = getWeekStart(monthStart);
    const monthLength = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth() + 1,
      0,
    ).getDate();
    const leadingDays = (monthStart.getDay() + 6) % 7;
    const gridLength = Math.ceil((leadingDays + monthLength) / 7) * 7;

    return Array.from({ length: gridLength }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      return date;
    });
  }, [calendarDate]);

  const selectedCreatorId = selectedCreator
    ? isDemo
      ? selectedCreator.id
      : selectedCreator.user_id
    : null;

  const matchingPrograms = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("tr-TR");
    return programs
      .filter(
        (program) =>
          (!selectedLabelId || program.label_ids.includes(selectedLabelId)) &&
          (!selectedCreator ||
            (selectedCreatorId !== null &&
              program.created_by === selectedCreatorId)) &&
          (!query ||
            program.title.toLocaleLowerCase("tr-TR").includes(query) ||
            program.related_person?.toLocaleLowerCase("tr-TR").includes(query)),
      )
      .sort((first, second) =>
        `${first.program_date}${first.start_time}`.localeCompare(
          `${second.program_date}${second.start_time}`,
        ),
      );
  }, [
    programs,
    search,
    selectedCreator,
    selectedCreatorId,
    selectedLabelId,
  ]);

  const filteredPrograms = useMemo(() => {
    const weekDates = new Set(weekDays.map(toDateKey));
    return matchingPrograms.filter((program) =>
      weekDates.has(program.program_date),
    );
  }, [matchingPrograms, weekDays]);

  const monthProgramPrefix = calendarDate
    ? `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, "0")}`
    : "";
  const monthPrograms = useMemo(
    () =>
      matchingPrograms.filter((program) =>
        program.program_date.startsWith(monthProgramPrefix),
      ),
    [matchingPrograms, monthProgramPrefix],
  );
  const periodPrograms =
    calendarView === "week" ? filteredPrograms : monthPrograms;

  const labelsById = useMemo(
    () => new Map(labels.map((label) => [label.id, label.name])),
    [labels],
  );

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("tr-TR");
    if (!query) return members;
    return members.filter(
      (member) =>
        member.name.toLocaleLowerCase("tr-TR").includes(query) ||
        member.email.toLocaleLowerCase("tr-TR").includes(query),
    );
  }, [members, search]);

  const weekLabel = weekDays.length
    ? `${new Intl.DateTimeFormat("tr-TR", {
        day: "numeric",
        month: "long",
      }).format(weekDays[0])} – ${new Intl.DateTimeFormat("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(weekDays[6])}`
    : "";
  const monthLabel = calendarDate
    ? new Intl.DateTimeFormat("tr-TR", {
        month: "long",
        year: "numeric",
      }).format(calendarDate)
    : "";
  const todayProgramCount = programs.filter(
    (program) =>
      program.program_date === todayDateKey &&
      (!selectedLabelId || program.label_ids.includes(selectedLabelId)) &&
      (!selectedCreator ||
        (selectedCreatorId !== null &&
          program.created_by === selectedCreatorId)),
  ).length;
  const programHours = periodPrograms.reduce((total, program) => {
    const [startHour, startMinute] = program.start_time.split(":").map(Number);
    const [endHour, endMinute] = program.end_time.split(":").map(Number);
    return total + (endHour * 60 + endMinute - startHour * 60 - startMinute) / 60;
  }, 0);

  function changeWeek(amount: number) {
    setCalendarDate((current) => {
      if (!current) return current;
      const next = getWeekStart(current);
      next.setDate(next.getDate() + amount * 7);
      next.setDate(next.getDate() + 3);
      return next;
    });
  }

  function changeMonth(amount: number) {
    setCalendarDate((current) => {
      if (!current) return current;
      return new Date(current.getFullYear(), current.getMonth() + amount, 15);
    });
  }

  function showWeekForDate(date: Date) {
    setCalendarDate(date);
    saveCalendarView("week");
  }

  function openProgramEditor(date: string, program?: CalendarProgram) {
    setSelectedProgram(program ?? null);
    setProgramTitle(program?.title ?? "");
    setProgramDate(program?.program_date ?? date);
    setProgramStart(program?.start_time ?? "09:00");
    setProgramEnd(program?.end_time ?? "10:00");
    setRelatedPerson(program?.related_person ?? "");
    setProgramLabelIds(program?.label_ids ?? []);
    setErrorMessage(null);
    setSuccessMessage(null);
    setModal("program");
  }

  function toggleProgramLabel(labelId: string) {
    setProgramLabelIds((current) =>
      current.includes(labelId)
        ? current.filter((id) => id !== labelId)
        : [...current, labelId],
    );
  }

  async function saveProgram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManagePrograms) {
      setErrorMessage("Program ekleme ve düzenleme yetkin yok.");
      return;
    }
    if (programEnd <= programStart) {
      setErrorMessage("Bitiş saati başlangıç saatinden sonra olmalı.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    const values = {
      title: programTitle.trim(),
      program_date: programDate,
      start_time: programStart,
      end_time: programEnd,
      related_person: relatedPerson.trim() || null,
      label_ids: programLabelIds,
    };
    let savedProgram: CalendarProgram = {
      id: selectedProgram?.id ?? crypto.randomUUID(),
      ...values,
      created_by: selectedProgram
        ? selectedProgram.created_by
        : isDemo
          ? members.find((member) => member.role === "owner")?.id ?? null
          : currentUserId,
    };

    if (!isDemo) {
      if (!teamId) {
        setErrorMessage("Takvim bilgisi bulunamadığı için program kaydedilemedi.");
        setIsSaving(false);
        return;
      }

      const supabase = createClient();
      const query = selectedProgram
        ? supabase
            .from("programs")
            .update(values)
            .eq("id", selectedProgram.id)
        : supabase.from("programs").insert({ ...values, team_id: teamId });
      const { data, error } = await query
        .select("id, title, program_date, start_time, end_time, related_person, label_ids, created_by")
        .single();

      if (error) {
        setErrorMessage(`Program kaydedilemedi: ${error.message}`);
        setIsSaving(false);
        return;
      }

      savedProgram = {
        ...data,
        program_date: String(data.program_date).slice(0, 10),
        start_time: formatTime(data.start_time),
        end_time: formatTime(data.end_time),
      };
    }

    setPrograms((current) =>
      selectedProgram
        ? current.map((program) =>
            program.id === selectedProgram.id ? savedProgram : program,
          )
        : [...current, savedProgram],
    );
    setModal(null);
    setSelectedProgram(null);
    setIsSaving(false);
  }

  function selectCalendarLabel(labelId: string | null) {
    setSelectedLabelId(labelId);
    setSelectedCreator(null);
    setSearch("");
    setActiveView("calendar");
  }

  function selectCalendarUser(member: TeamMember) {
    if (!canViewCalendar) {
      setActiveView("team");
      setSearch(member.name);
      return;
    }

    setSelectedCreator(member);
    setSelectedLabelId(null);
    setSearch("");
    setActiveView("calendar");
  }

  function openLabelEditor(label?: ProgramLabel) {
    setSelectedLabel(label ?? null);
    setLabelName(label?.name ?? "");
    setErrorMessage(null);
    setSuccessMessage(null);
    setModal("label");
  }

  async function saveLabel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManagePrograms) return;
    const name = labelName.trim();
    if (!name) {
      setErrorMessage("Etiket adı gerekli.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    try {
      let savedLabel: ProgramLabel;
      if (isDemo) {
        const duplicate = labels.some(
          (label) =>
            label.name.toLocaleLowerCase("tr-TR") ===
              name.toLocaleLowerCase("tr-TR") &&
            label.id !== selectedLabel?.id,
        );
        if (duplicate) {
          setErrorMessage("Bu etiket adı zaten kullanılıyor.");
          return;
        }
        savedLabel = {
          id: selectedLabel?.id ?? crypto.randomUUID(),
          name,
          sort_order:
            selectedLabel?.sort_order ??
            Math.max(0, ...labels.map((label) => label.sort_order)) + 1,
        };
      } else {
        if (!teamId) {
          setErrorMessage("Takvim bilgisi bulunamadığı için etiket kaydedilemedi.");
          return;
        }
        const supabase = createClient();
        const query = selectedLabel
          ? supabase
              .from("program_labels")
              .update({ name })
              .eq("id", selectedLabel.id)
              .eq("team_id", teamId)
          : supabase.from("program_labels").insert({
              team_id: teamId,
              name,
              sort_order:
                Math.max(0, ...labels.map((label) => label.sort_order)) + 1,
            });
        const { data, error } = await query
          .select("id, name, sort_order")
          .single();

        if (error) {
          setErrorMessage(`Etiket kaydedilemedi: ${error.message}`);
          return;
        }
        if (!isProgramLabel(data)) {
          setErrorMessage("Etiket kaydedildi ancak kayıt bilgisi alınamadı.");
          return;
        }
        savedLabel = data;
      }

      setLabels((current) =>
        [...current.filter((label) => label.id !== savedLabel.id), savedLabel]
          .sort((first, second) => first.sort_order - second.sort_order),
      );
      setSuccessMessage(
        selectedLabel ? "Etiket güncellendi." : "Yeni etiket eklendi.",
      );
      setModal(null);
      setSelectedLabel(null);
    } catch (error) {
      setErrorMessage(
        `Etiket kaydedilemedi: ${
          error instanceof Error ? error.message : "Ağ hatası oluştu."
        }`,
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteLabel() {
    if (!selectedLabel || !canManagePrograms) return;
    if (
      !window.confirm(
        `${selectedLabel.name} etiketi silinsin mi? Bu etiket programlardan kaldırılır.`,
      )
    ) {
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    try {
      if (!isDemo) {
        const { error } = await createClient()
          .from("program_labels")
          .delete()
          .eq("id", selectedLabel.id)
          .eq("team_id", teamId);
        if (error) {
          setErrorMessage(`Etiket silinemedi: ${error.message}`);
          return;
        }
      }

      setLabels((current) =>
        current.filter((label) => label.id !== selectedLabel.id),
      );
      setPrograms((current) =>
        current.map((program) =>
          program.label_ids.includes(selectedLabel.id)
            ? {
                ...program,
                label_ids: program.label_ids.filter(
                  (labelId) => labelId !== selectedLabel.id,
                ),
              }
            : program,
        ),
      );
      if (selectedLabelId === selectedLabel.id) setSelectedLabelId(null);
      setModal(null);
      setSelectedLabel(null);
      setSuccessMessage("Etiket silindi.");
    } catch (error) {
      setErrorMessage(
        `Etiket silinemedi: ${
          error instanceof Error ? error.message : "Ağ hatası oluştu."
        }`,
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteProgram() {
    if (!selectedProgram || !canManagePrograms) return;
    setIsSaving(true);
    setErrorMessage(null);

    if (!isDemo) {
      const { error } = await createClient()
        .from("programs")
        .delete()
        .eq("id", selectedProgram.id);

      if (error) {
        setErrorMessage(`Program silinemedi: ${error.message}`);
        setIsSaving(false);
        return;
      }
    }

    setPrograms((current) =>
      current.filter((program) => program.id !== selectedProgram.id),
    );
    setModal(null);
    setSelectedProgram(null);
    setIsSaving(false);
  }

  function openInvitation(member?: TeamMember) {
    setSelectedMember(member ?? null);
    setMemberName(member?.name ?? "");
    setMemberEmail(member?.email ?? "");
    setInvitePermissions(
      member
        ? {
            can_view_calendar: member.can_view_calendar,
            can_manage_programs: member.can_manage_programs,
            can_manage_team: member.can_manage_team,
          }
        : defaultInvitePermissions,
    );
    setErrorMessage(null);
    setSuccessMessage(null);
    setModal("invite");
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageTeam) {
      setErrorMessage("Kullanıcı davet etme yetkin yok.");
      return;
    }
    if (
      !invitePermissions.can_view_calendar &&
      !invitePermissions.can_manage_programs &&
      !invitePermissions.can_manage_team
    ) {
      setErrorMessage("En az bir erişim yetkisi seçmelisin.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    const email = memberEmail.trim().toLowerCase();

    if (isDemo) {
      if (members.some((member) => member.email.toLowerCase() === email)) {
        setErrorMessage("Bu e-posta adresi zaten listede.");
        setIsSaving(false);
        return;
      }

      setMembers((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          user_id: null,
          name: memberName.trim(),
          email,
          role: "member",
          color: memberColors[current.length % memberColors.length],
          ...invitePermissions,
        },
      ]);
      setSuccessMessage(
        "Demo modunda e-posta gönderilmedi; örnek kullanıcı eklendi.",
      );
      setMemberName("");
      setMemberEmail("");
      setInvitePermissions(defaultInvitePermissions);
      setSelectedMember(null);
      setModal(null);
      setIsSaving(false);
      return;
    }

    try {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: memberName.trim(),
          email,
          permissions: invitePermissions,
        }),
      });
      const result: unknown = await response.json();

      if (!response.ok) {
        const message =
          result && typeof result === "object" && "error" in result
            ? String(result.error)
            : "Davet gönderilemedi.";
        setErrorMessage(message);
        setIsSaving(false);
        return;
      }

      if (
        !result ||
        typeof result !== "object" ||
        !("member" in result)
      ) {
        setErrorMessage("Davet gönderildi ancak üye bilgisi alınamadı.");
        setIsSaving(false);
        return;
      }

      const invitedMember = result.member;
      if (!isTeamMember(invitedMember)) {
        setErrorMessage("Davet gönderildi ancak üye bilgisi alınamadı.");
        setIsSaving(false);
        return;
      }

      setMembers((current) => {
        const existingIndex = current.findIndex(
          (member) => member.id === invitedMember.id,
        );
        if (existingIndex < 0) return [...current, invitedMember];
        return current.map((member, index) =>
          index === existingIndex ? invitedMember : member,
        );
      });
      setSuccessMessage(`Davet e-postası ${email} adresine gönderildi.`);
      setMemberName("");
      setMemberEmail("");
      setInvitePermissions(defaultInvitePermissions);
      setSelectedMember(null);
      setModal(null);
    } catch (error) {
      setErrorMessage(
        `Davet isteği gönderilemedi: ${
          error instanceof Error ? error.message : "Ağ hatası oluştu."
        }`,
      );
    } finally {
      setIsSaving(false);
    }
  }

  function openMemberPermissions(member: TeamMember) {
    setSelectedMember(member);
    setPermissionForm({
      can_view_calendar: member.can_view_calendar,
      can_manage_programs: member.can_manage_programs,
      can_manage_team: member.can_manage_team,
    });
    setErrorMessage(null);
    setSuccessMessage(null);
    setModal("permissions");
  }

  async function saveMemberPermissions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMember || !canManageTeam) return;
    setIsSaving(true);
    setErrorMessage(null);

    try {
      let updatedMember: TeamMember | null = null;
      if (!isDemo) {
        const response = await fetch("/api/team-members", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            memberId: selectedMember.id,
            permissions: permissionForm,
          }),
        });
        const result: unknown = await response.json();

        if (!response.ok) {
          const message =
            result && typeof result === "object" && "error" in result
              ? String(result.error)
              : "Yetkiler güncellenemedi.";
          setErrorMessage(message);
          return;
        }

        if (
          !result ||
          typeof result !== "object" ||
          !("member" in result) ||
          !isTeamMember(result.member)
        ) {
          setErrorMessage("Yetkiler güncellendi ancak üye bilgisi alınamadı.");
          return;
        }
        updatedMember = result.member;
      }

      setMembers((current) =>
        current.map((member) =>
          member.id === selectedMember.id
            ? updatedMember ?? { ...member, ...permissionForm }
            : member,
        ),
      );
      setModal(null);
      setSelectedMember(null);
    } catch (error) {
      setErrorMessage(
        `Yetkiler güncellenemedi: ${
          error instanceof Error ? error.message : "Ağ hatası oluştu."
        }`,
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function removeMember(member: TeamMember) {
    if (member.role === "owner" || !canManageTeam) return;
    if (
      !window.confirm(
        `${member.name} kullanıcısının takvim erişimi kaldırılsın mı?`,
      )
    ) {
      return;
    }

    setErrorMessage(null);
    if (!isDemo) {
      const { error } = await createClient()
        .from("team_members")
        .delete()
        .eq("id", member.id);

      if (error) {
        setErrorMessage(`Kullanıcı erişimi kaldırılamadı: ${error.message}`);
        return;
      }
    }

    setMembers((current) => current.filter((entry) => entry.id !== member.id));
    if (selectedCreator?.id === member.id) setSelectedCreator(null);
  }

  async function signOut() {
    if (isDemo) {
      router.push("/login");
      return;
    }
    const { error } = await createClient().auth.signOut();
    if (error) {
      setErrorMessage(`Oturum kapatılamadı: ${error.message}`);
      return;
    }
    router.replace("/login");
  }

  if (!isReady || !calendarDate) {
    return (
      <main className="loading-screen" aria-label="Uygulama yükleniyor">
        <span className="loading-mark"><CalendarDays size={20} /></span>
        <span>Ajandam hazırlanıyor...</span>
      </main>
    );
  }

  return (
    <SidebarProvider className="app-shell">
      <Sidebar className="app-sidebar" collapsible="offcanvas" variant="sidebar">
        <SidebarHeader className="sidebar-header">
          <Link className="brand" href="/" aria-label="Ajandam ana sayfa">
            <span className="brand-icon"><CalendarDays size={19} strokeWidth={2.2} /></span>
            <span>ajandam</span>
            <span className="brand-period">.</span>
          </Link>
        </SidebarHeader>

        <SidebarContent className="sidebar-content">
          <SidebarGroup>
            <SidebarGroupLabel className="sidebar-section-label">MENÜ</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {canViewCalendar && (
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      className="sidebar-nav-button"
                      isActive={activeView === "calendar" && !selectedCreator}
                      onClick={() => {
                        setSelectedCreator(null);
                        setActiveView("calendar");
                      }}
                    >
                      <CalendarDays />
                      <span>Program takvimi</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
                {canManageTeam && (
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      className="sidebar-nav-button"
                      isActive={activeView === "team"}
                      onClick={() => setActiveView("team")}
                    >
                      <Users />
                      <span>Kullanıcılar</span>
                      <SidebarMenuBadge>{members.length}</SidebarMenuBadge>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {canManageTeam && (
            <Collapsible
              className="sidebar-collapsible"
              open={usersSectionOpen}
              onOpenChange={(isOpen) => saveSidebarPreference("users", isOpen)}
            >
              <SidebarGroup>
                <SidebarGroupLabel className="sidebar-section-label">
                  <CollapsibleTrigger className="sidebar-section-toggle">
                    <span>KULLANICILAR</span>
                    <ChevronDown className="sidebar-section-chevron" />
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
                <SidebarGroupAction
                  className="tiny-add"
                  type="button"
                  aria-label="Kullanıcı davet et"
                  title="Kullanıcı davet et"
                  onClick={() => openInvitation()}
                >
                  <Plus />
                </SidebarGroupAction>
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu className="sidebar-members">
                      {members.slice(0, 5).map((member) => (
                        <SidebarMenuItem key={member.id}>
                          <SidebarMenuButton
                            className="sidebar-member"
                            isActive={selectedCreator?.id === member.id}
                            aria-pressed={selectedCreator?.id === member.id}
                            onClick={() => selectCalendarUser(member)}
                          >
                            <span className="presence-dot" style={{ backgroundColor: member.color }} />
                            <span>{member.name}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                      {members.length > 5 && (
                        <SidebarMenuItem>
                          <SidebarMenuButton
                            className="sidebar-member more-members"
                            onClick={() => setActiveView("team")}
                          >
                            +{members.length - 5} kişi daha
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      )}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          )}

          {(canViewCalendar || canManagePrograms) && (
            <Collapsible
              className="sidebar-collapsible"
              open={labelsSectionOpen}
              onOpenChange={(isOpen) => saveSidebarPreference("labels", isOpen)}
            >
              <SidebarGroup>
                <SidebarGroupLabel className="sidebar-section-label">
                  <CollapsibleTrigger className="sidebar-section-toggle">
                    <span>ETİKETLER</span>
                    <ChevronDown className="sidebar-section-chevron" />
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
                {canManagePrograms && (
                  <SidebarGroupAction
                    className="tiny-add"
                    type="button"
                    aria-label="Yeni etiket ekle"
                    title="Yeni etiket ekle"
                    onClick={() => openLabelEditor()}
                  >
                    <Plus />
                  </SidebarGroupAction>
                )}
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu className="sidebar-label-list">
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          className="sidebar-label"
                          isActive={selectedLabelId === null}
                          aria-pressed={selectedLabelId === null}
                          aria-label="Tüm programları göster"
                          onClick={() => selectCalendarLabel(null)}
                        >
                          <Tag />
                          <span>Tüm programlar</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      {labels.map((label) => (
                        <SidebarMenuItem className="sidebar-label-row" key={label.id}>
                          <SidebarMenuButton
                            className="sidebar-label"
                            isActive={selectedLabelId === label.id}
                            aria-pressed={selectedLabelId === label.id}
                            aria-label={`${label.name} etiketindeki programları göster`}
                            onClick={() => selectCalendarLabel(label.id)}
                          >
                            <Tag />
                            <span>{label.name}</span>
                          </SidebarMenuButton>
                          {canManagePrograms && (
                            <SidebarMenuAction
                              className="sidebar-label-edit"
                              aria-label={`${label.name} etiketini düzenle`}
                              title={`${label.name} etiketini düzenle`}
                              onClick={() => openLabelEditor(label)}
                            >
                              <Pencil />
                            </SidebarMenuAction>
                          )}
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          )}
        </SidebarContent>

        <SidebarFooter className="sidebar-footer">
          <div className="profile-card">
            <span className="profile-avatar">{initials(adminName)}</span>
            <span className="profile-copy">
              <span className="profile-name">{adminName}</span>
              <span className="profile-role">
                {isDemo ? "Demo sürümü" : "Hesabım"}
              </span>
            </span>
            <button
              className="profile-menu"
              type="button"
              aria-label="Oturumu kapat"
              title="Oturumu kapat"
              onClick={() => void signOut()}
            >
              <LogOut size={18} />
            </button>
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="main-panel">
        <header className="topbar">
          <div className="topbar-leading">
            <SidebarTrigger className="sidebar-toggle" aria-label="Menüyü aç/kapat" />
            <div className="breadcrumbs">
            <span>Ajandam</span>
            <span className="breadcrumb-divider">/</span>
            <strong>
              {activeView === "calendar"
                ? selectedCreator
                  ? selectedCreator.name
                  : selectedLabelId
                    ? labelsById.get(selectedLabelId) ?? "Program takvimi"
                    : "Program takvimi"
                : "Kullanıcılar"}
            </strong>
            </div>
          </div>
          <div className="topbar-actions">
            {isDemo && <span className="demo-pill"><span /> Demo modu</span>}
            {!isDemo && activeView === "calendar" && canManageTeam && (
              <Button
                variant="outline"
                className="invite-button"
                onClick={() => void openCalendarFeed()}
              >
                <Link2 size={16} /> Takvime abone ol
              </Button>
            )}
            {activeView === "calendar" && canManagePrograms && (
              <Button
                variant="outline"
                className="invite-button"
                onClick={() =>
                  openProgramEditor(todayDateKey ?? toDateKey(new Date()))
                }
              >
                <Plus size={16} /> Program ekle
              </Button>
            )}
            {activeView === "team" && canManageTeam && (
              <Button
                variant="outline"
                className="invite-button"
                onClick={() => openInvitation()}
              >
                <Plus size={16} /> Kullanıcı davet et
              </Button>
            )}
          </div>
        </header>

        <div className="content-area">
          {errorMessage && (
            <div className="error-banner" role="alert">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Uyarıyı kapat"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {successMessage && (
            <div className="success-banner" role="status">
              <span>{successMessage}</span>
              <button
                type="button"
                onClick={() => setSuccessMessage(null)}
                aria-label="Bildirimi kapat"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {isDemo && (
            <div className="demo-banner">
              <span className="demo-banner-icon"><CalendarDays size={17} /></span>
              <span>
                <strong>Örnek takvim</strong>
                <span>Program ve kullanıcı değişiklikleri bu tarayıcıda saklanır.</span>
              </span>
              <Button variant="outline" size="sm" onClick={() => router.push("/login")}>
                Supabase&apos;i bağla <ArrowRight size={14} />
              </Button>
            </div>
          )}

          {activeView === "calendar" && canViewCalendar ? (
            <>
              <div className="stats-row">
                <div className="stat-card">
                  <span className="stat-icon stat-violet"><CalendarDays size={17} /></span>
                  <span className="stat-copy">
                    <span className="stat-label">
                      {calendarView === "week" ? "BU HAFTA" : "BU AY"}
                    </span>
                    <strong>{periodPrograms.length}</strong>
                  </span>
                  <span className="stat-note">program</span>
                </div>
                <div className="stat-card">
                  <span className="stat-icon stat-green"><Clock3 size={17} /></span>
                  <span className="stat-copy">
                    <span className="stat-label">PLANLANAN SÜRE</span>
                    <strong>{programHours.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sa</strong>
                  </span>
                  <span className="stat-note">
                    {calendarView === "week" ? "bu hafta" : "bu ay"}
                  </span>
                </div>
                <div className="stat-card stat-card-wide">
                  <span className="stat-icon stat-orange"><CalendarDays size={17} /></span>
                  <span className="stat-copy">
                    <span className="stat-label">BUGÜN</span>
                    <strong>{todayProgramCount} program</strong>
                  </span>
                  <span className="stat-note">
                    {calendarView === "week" ? weekLabel : monthLabel}
                  </span>
                </div>
              </div>

              <section className="calendar-card">
                <div className="calendar-toolbar">
                  <div className="calendar-title-group">
                    <h2>{calendarView === "week" ? "Haftalık programlar" : monthLabel}</h2>
                    <span className="calendar-subtitle">
                      {selectedCreator
                        ? `${selectedCreator.name} tarafından eklenen programlar`
                        : selectedLabelId
                          ? `${labelsById.get(selectedLabelId) ?? "Seçili etiket"} programları`
                          : canManagePrograms
                            ? "Program kartına tıklayarak düzenleyebilirsin"
                            : "Takvimdeki programları görüntülüyorsun"}
                    </span>
                  </div>
                  <div className="calendar-tools">
                    <label className="search-field">
                      <Search size={16} />
                      <input
                        aria-label="Programlarda ara"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Program veya kişi ara..."
                      />
                      {search && (
                        <button
                          type="button"
                          onClick={() => setSearch("")}
                          aria-label="Aramayı temizle"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </label>
                    {labels.length > 0 && (
                      <select
                        className="calendar-label-filter"
                        aria-label="Etikete göre filtrele"
                        value={selectedLabelId ?? ""}
                        onChange={(event) =>
                          selectCalendarLabel(event.target.value || null)
                        }
                      >
                        <option value="">Tüm etiketler</option>
                        {labels.map((label) => (
                          <option key={label.id} value={label.id}>
                            {label.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="calendar-view-switch" role="group" aria-label="Takvim görünümü">
                      <button
                        type="button"
                        aria-pressed={calendarView === "week"}
                        className={calendarView === "week" ? "is-active" : ""}
                        onClick={() => {
                          if (calendarDate && calendarView === "month") {
                            setCalendarDate(
                              new Date(
                                calendarDate.getFullYear(),
                                calendarDate.getMonth(),
                                1,
                              ),
                            );
                          }
                          saveCalendarView("week");
                        }}
                      >
                        Hafta
                      </button>
                      <button
                        type="button"
                        aria-pressed={calendarView === "month"}
                        className={calendarView === "month" ? "is-active" : ""}
                        onClick={() => saveCalendarView("month")}
                      >
                        Ay
                      </button>
                    </div>
                    <span className="toolbar-divider" />
                    <Button
                      variant="outline"
                      size="sm"
                      className="today-button"
                      onClick={() => setCalendarDate(new Date())}
                    >
                      Bugün
                    </Button>
                    <div className="week-controls">
                      <button
                        type="button"
                        aria-label={`Önceki ${calendarView === "week" ? "hafta" : "ay"}`}
                        onClick={() =>
                          calendarView === "week" ? changeWeek(-1) : changeMonth(-1)
                        }
                      >
                        <ArrowLeft size={16} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Sonraki ${calendarView === "week" ? "hafta" : "ay"}`}
                        onClick={() =>
                          calendarView === "week" ? changeWeek(1) : changeMonth(1)
                        }
                      >
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                </div>

                {calendarView === "week" ? (
                  <div className="schedule-scroll">
                    <div className="program-calendar">
                      {weekDays.map((date) => {
                        const dateKey = toDateKey(date);
                        const dayPrograms = filteredPrograms.filter(
                          (program) => program.program_date === dateKey,
                        );
                        const isToday = dateKey === todayDateKey;
                        return (
                          <section className="program-day" key={dateKey}>
                            <header className={`program-day-header ${isToday ? "today-heading" : ""}`}>
                              <span>{new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(date)}</span>
                              <strong>{date.getDate()}</strong>
                              {isToday && <i />}
                            </header>
                            <div className="program-day-list">
                              {dayPrograms.map((program, index) => {
                                const color = memberColors[index % memberColors.length];
                                const programLabelNames = program.label_ids
                                  .map((labelId) => labelsById.get(labelId))
                                  .filter((name): name is string => Boolean(name));
                                return (
                                  <button
                                    className="program-card"
                                    key={program.id}
                                    type="button"
                                    disabled={!canManagePrograms}
                                    style={{ "--program-color": color } as ProgramCardStyle}
                                    onClick={() =>
                                      canManagePrograms &&
                                      openProgramEditor(dateKey, program)
                                    }
                                  >
                                    <span className="program-card-time">
                                      {formatTime(program.start_time)} – {formatTime(program.end_time)}
                                    </span>
                                    <strong>{program.title}</strong>
                                    {programLabelNames.length > 0 && (
                                      <span className="program-card-label">
                                        {programLabelNames.join(" · ")}
                                      </span>
                                    )}
                                    {program.related_person && (
                                      <span className="program-card-person">{program.related_person}</span>
                                    )}
                                  </button>
                                );
                              })}
                              {dayPrograms.length === 0 && (
                                <span className="day-empty">
                                  {search
                                    ? "Eşleşme yok"
                                    : selectedCreator
                                      ? "Bu kullanıcının eklediği program yok"
                                      : selectedLabelId
                                        ? "Bu etiket için program yok"
                                        : "Program yok"}
                                </span>
                              )}
                            </div>
                            {canManagePrograms && (
                              <button
                                className="day-add"
                                type="button"
                                onClick={() => openProgramEditor(dateKey)}
                              >
                                <Plus size={13} /> Ekle
                              </button>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="schedule-scroll">
                    <div className="month-calendar">
                      {["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map(
                        (weekday) => (
                          <div className="month-weekday" key={weekday}>
                            {weekday}
                          </div>
                        ),
                      )}
                      {monthDays.map((date) => {
                        const dateKey = toDateKey(date);
                        const dayPrograms = matchingPrograms.filter(
                          (program) => program.program_date === dateKey,
                        );
                        const isToday = dateKey === todayDateKey;
                        const isCurrentMonth =
                          date.getMonth() === calendarDate.getMonth();
                        const classes = [
                          "month-day",
                          !isCurrentMonth && "month-day-outside",
                          isToday && "month-day-today",
                        ]
                          .filter(Boolean)
                          .join(" ");

                        return (
                          <section className={classes} key={dateKey}>
                            <header className="month-day-header">
                              <button
                                type="button"
                                className="month-date-button"
                                aria-label={`${new Intl.DateTimeFormat("tr-TR", {
                                  dateStyle: "long",
                                }).format(date)} haftasını göster`}
                                onClick={() => showWeekForDate(date)}
                              >
                                {date.getDate()}
                              </button>
                              {isToday && <span className="month-today-label">Bugün</span>}
                              {canManagePrograms && (
                                <button
                                  type="button"
                                  className="month-day-add"
                                  aria-label={`${dateKey} tarihine program ekle`}
                                  onClick={() => openProgramEditor(dateKey)}
                                >
                                  <Plus size={14} />
                                </button>
                              )}
                            </header>
                            <div className="month-day-programs">
                              {dayPrograms.slice(0, 3).map((program, index) => (
                                <button
                                  className="month-program"
                                  key={program.id}
                                  type="button"
                                  disabled={!canManagePrograms}
                                  style={{
                                    "--program-color":
                                      memberColors[index % memberColors.length],
                                  } as ProgramCardStyle}
                                  title={`${formatTime(program.start_time)} ${program.title}${
                                    program.label_ids.length
                                      ? ` · ${program.label_ids
                                          .map((labelId) => labelsById.get(labelId))
                                          .filter((name): name is string => Boolean(name))
                                          .join(" · ")}`
                                      : ""
                                  }`}
                                  onClick={() =>
                                    canManagePrograms &&
                                    openProgramEditor(dateKey, program)
                                  }
                                >
                                  <span>{formatTime(program.start_time)}</span>
                                  <strong>{program.title}</strong>
                                </button>
                              ))}
                              {dayPrograms.length > 3 && (
                                <button
                                  type="button"
                                  className="month-program-more"
                                  onClick={() => showWeekForDate(date)}
                                >
                                  +{dayPrograms.length - 3} program daha
                                </button>
                              )}
                            </div>
                          </section>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="calendar-footer">
                  <span><span className="legend-dot" /> Program</span>
                  <span>İlgili personel alanı serbest metindir ve isteğe bağlıdır</span>
                </div>
              </section>
            </>
          ) : activeView === "team" && canManageTeam ? (
            <section className="team-page">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">KULLANICI YÖNETİMİ</div>
                  <h1>Kullanıcılar</h1>
                  <p>Kullanıcıları davet et ve her biri için erişim yetkilerini belirle.</p>
                </div>
                <Button className="primary-action" onClick={() => openInvitation()}>
                  <Plus size={17} /> Kullanıcı davet et
                </Button>
              </div>
              <div className="team-toolbar">
                <label className="search-field team-search">
                  <Search size={16} />
                  <input
                    aria-label="Kullanıcı ara"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="İsim veya e-posta ara..."
                  />
                </label>
                <span className="team-count">{filteredMembers.length} kişi</span>
              </div>
              <div className="team-list">
                {filteredMembers.map((member) => (
                  <article className="team-member-card" key={member.id}>
                    <MemberAvatar member={member} />
                    <div className="team-member-info">
                      <strong>{member.name}</strong>
                      <span>{member.email}</span>
                    </div>
                    <span className={`role-badge ${member.role === "owner" ? "role-owner" : ""}`}>
                      {member.role === "owner"
                        ? "Yönetici"
                        : member.user_id
                          ? "Hesap davet edildi"
                          : "Davet bekliyor"}
                    </span>
                    {member.role !== "owner" && (
                      <div className="member-actions">
                        {member.user_id ? (
                          member.user_id !== currentUserId && (
                            <button
                              type="button"
                              className="member-permissions"
                              onClick={() => openMemberPermissions(member)}
                            >
                              Yetkiler
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            className="member-permissions"
                            onClick={() => openInvitation(member)}
                          >
                            Davet et
                          </button>
                        )}
                        {member.user_id !== currentUserId && (
                          <button
                            type="button"
                            className="remove-member"
                            onClick={() => void removeMember(member)}
                            aria-label={`${member.name} adlı kullanıcıyı sil`}
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {filteredMembers.length === 0 && (
                  <div className="empty-team">Henüz bir kullanıcı yok.</div>
                )}
              </div>
              <div className="team-tip">
                <span className="team-tip-icon"><CalendarDays size={17} /></span>
                <span>
                  <strong>Kullanıcılar kendi şifrelerini belirler</strong>
                  Davet e-postasındaki bağlantıyla hesabını tamamlayıp giriş yapabilirler.
                </span>
              </div>
            </section>
          ) : (
            <div className="permission-empty" role="status">
              <Users size={22} />
              <strong>Bu sayfaya erişim yetkin yok.</strong>
              <span>Takvim yöneticisinden gerekli yetkiyi iste.</span>
            </div>
          )}

          <footer className="app-footer">
            <span></span>
            <span>      
              <a
                    className="auth-caption"
                    href="https://orbitus.dev"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Orbitus.dev tarafından geliştirildi
                  </a></span>
          </footer>
        </div>
      </SidebarInset>

      {modal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) setModal(null);
          }}
        >
          <section
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <div className="modal-header">
              <div>
                <span className="modal-eyebrow">
                  {modal === "program"
                    ? "TAKVİM"
                    : modal === "label"
                      ? "ETİKET YÖNETİMİ"
                      : modal === "feed"
                        ? "TAKVİM PAYLAŞIMI"
                        : "KULLANICI YÖNETİMİ"}
                </span>
                <h2 id="modal-title">
                  {modal === "program"
                    ? selectedProgram
                      ? "Programı düzenle"
                      : "Takvime program ekle"
                    : modal === "label"
                      ? selectedLabel
                        ? "Etiketi düzenle"
                        : "Yeni etiket ekle"
                      : modal === "feed"
                        ? "Takvim abonelik bağlantısı"
                      : modal === "permissions"
                        ? "Kullanıcı yetkilerini düzenle"
                        : "Kullanıcı davet et"}
                </h2>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Pencereyi kapat"
                onClick={() => setModal(null)}
                disabled={isSaving}
              >
                <X size={18} />
              </button>
            </div>

            {modal === "program" ? (
              <form className="modal-form" onSubmit={(event) => void saveProgram(event)}>
                <label>
                  Program adı
                  <input
                    autoFocus
                    required
                    maxLength={120}
                    value={programTitle}
                    onChange={(event) => setProgramTitle(event.target.value)}
                    placeholder="Örn. Müşteri görüşmesi"
                  />
                </label>
                <label>
                  Tarih
                  <input
                    type="date"
                    required
                    value={programDate}
                    onChange={(event) => setProgramDate(event.target.value)}
                  />
                </label>
                <div className="time-fields">
                  <label>
                    Başlangıç saati
                    <input
                      type="time"
                      required
                      value={programStart}
                      onChange={(event) => setProgramStart(event.target.value)}
                    />
                  </label>
                  <span className="time-separator">—</span>
                  <label>
                    Bitiş saati
                    <input
                      type="time"
                      required
                      min={programStart}
                      value={programEnd}
                      onChange={(event) => setProgramEnd(event.target.value)}
                    />
                  </label>
                </div>
                <fieldset className="permission-options program-label-options">
                  <legend>
                    Etiketler <span className="optional-label">(isteğe bağlı)</span>
                  </legend>
                  {labels.map((label) => (
                    <label key={label.id}>
                      <input
                        type="checkbox"
                        checked={programLabelIds.includes(label.id)}
                        onChange={() => toggleProgramLabel(label.id)}
                      />
                      {label.name}
                    </label>
                  ))}
                </fieldset>
                <label>
                  <span>
                    İlgili personel <span className="optional-label">(isteğe bağlı)</span>
                  </span>
                  <input
                    maxLength={120}
                    value={relatedPerson}
                    onChange={(event) => setRelatedPerson(event.target.value)}
                    placeholder="İsim veya not yaz..."
                  />
                </label>
                {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
                <div className="modal-actions">
                  {selectedProgram && (
                    <Button
                      type="button"
                      variant="outline"
                      className="delete-program"
                      onClick={() => void deleteProgram()}
                      disabled={isSaving}
                    >
                      <Trash2 size={15} /> Sil
                    </Button>
                  )}
                  <Button type="button" variant="outline" onClick={() => setModal(null)} disabled={isSaving}>
                    Vazgeç
                  </Button>
                  <Button
                    type="submit"
                    className="primary-action"
                    disabled={isSaving || programEnd <= programStart}
                  >
                    {isSaving ? "Kaydediliyor..." : <><Check size={16} /> Kaydet</>}
                  </Button>
                </div>
              </form>
            ) : modal === "label" ? (
              <form className="modal-form" onSubmit={(event) => void saveLabel(event)}>
                <label>
                  Etiket adı
                  <input
                    autoFocus
                    required
                    maxLength={60}
                    value={labelName}
                    onChange={(event) => setLabelName(event.target.value)}
                    placeholder="Örn. 1.Ders"
                  />
                </label>
                {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
                <div className="modal-actions">
                  {selectedLabel && (
                    <Button
                      type="button"
                      variant="outline"
                      className="delete-program"
                      onClick={() => void deleteLabel()}
                      disabled={isSaving}
                    >
                      <Trash2 size={15} /> Sil
                    </Button>
                  )}
                  <Button type="button" variant="outline" onClick={() => setModal(null)} disabled={isSaving}>
                    Vazgeç
                  </Button>
                  <Button type="submit" className="primary-action" disabled={isSaving}>
                    {isSaving ? "Kaydediliyor..." : <><Check size={16} /> Kaydet</>}
                  </Button>
                </div>
              </form>
            ) : modal === "invite" ? (
              <form className="modal-form" onSubmit={(event) => void sendInvitation(event)}>
                <label>
                  Ad soyad
                  <input
                    autoFocus
                    required
                    maxLength={80}
                    value={memberName}
                    onChange={(event) => setMemberName(event.target.value)}
                    placeholder="Örn. Ece Demir"
                  />
                </label>
                <label>
                  E-posta adresi
                  <input
                    required
                    type="email"
                    maxLength={254}
                    value={memberEmail}
                    onChange={(event) => setMemberEmail(event.target.value)}
                    placeholder="ece@ornek.com"
                  />
                </label>
                <fieldset className="permission-options">
                  <legend>Erişim yetkileri</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={invitePermissions.can_view_calendar}
                      onChange={(event) =>
                        setInvitePermissions((current) => ({
                          ...current,
                          can_view_calendar: event.target.checked,
                        }))
                      }
                    />
                    Takvimi görüntüle
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={invitePermissions.can_manage_programs}
                      onChange={(event) =>
                        setInvitePermissions((current) => ({
                          ...current,
                          can_manage_programs: event.target.checked,
                        }))
                      }
                    />
                    Program ekle ve düzenle
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={invitePermissions.can_manage_team}
                      onChange={(event) =>
                        setInvitePermissions((current) => ({
                          ...current,
                          can_manage_team: event.target.checked,
                        }))
                      }
                    />
                    Kullanıcıları yönet ve davet et
                  </label>
                </fieldset>
                {isDemo && (
                  <div className="form-note">
                    <Users size={16} />
                    <span>Demo modunda gerçek e-posta gönderilmez. Canlı davet için Supabase ayarlarını ekle.</span>
                  </div>
                )}
                {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
                <div className="modal-actions">
                  <Button type="button" variant="outline" onClick={() => setModal(null)} disabled={isSaving}>
                    Vazgeç
                  </Button>
                  <Button
                    type="submit"
                    className="primary-action"
                    disabled={
                      isSaving ||
                      (!invitePermissions.can_view_calendar &&
                        !invitePermissions.can_manage_programs &&
                        !invitePermissions.can_manage_team)
                    }
                  >
                    {isSaving ? "Davet gönderiliyor..." : <><Plus size={16} /> Davet gönder</>}
                  </Button>
                </div>
              </form>
            ) : modal === "feed" ? (
              <div className="modal-form">
                <div className="form-note">
                  <CalendarDays size={16} />
                  <span>
                    Bu özel bağlantı tüm programları salt okunur olarak paylaşır.
                    Telefon takvimleri yeni değişiklikleri kendi yenileme sıklığında alır.
                    Bağlantıyı yenilemek eski URL&apos;yi geçersiz kılar.
                  </span>
                </div>
                {feedLoading ? (
                  <p className="feed-status" role="status">Bağlantı durumu yükleniyor...</p>
                ) : feedEnabled && feedUrl ? (
                  <>
                    <label>
                      Abonelik URL&apos;si
                      <input readOnly value={feedUrl} onFocus={(event) => event.currentTarget.select()} />
                    </label>
                    <p className="feed-status">
                      Saat dilimi: Europe/Istanbul. Bu bağlantıya sahip olan herkes takvimi görebilir.
                    </p>
                    {feedCopied && (
                      <p className="feed-status" role="status">
                        Bağlantı panoya kopyalandı.
                      </p>
                    )}
                  </>
                ) : !feedError ? (
                  <p className="feed-status">Henüz etkin bir abonelik bağlantısı yok.</p>
                ) : null}
                {feedError && <p className="form-error" role="alert">{feedError}</p>}
                <div className="modal-actions">
                  {feedEnabled && feedUrl && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void revokeCalendarFeedLink()}
                        disabled={isSaving || feedLoading || (Boolean(feedError) && !feedUrl)}
                      >
                        Bağlantıyı iptal et
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void copyCalendarFeedLink()}
                        disabled={isSaving || feedLoading}
                      >
                        <Copy size={15} /> Kopyala
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    className="primary-action"
                    onClick={() => void createCalendarFeedLink()}
                    disabled={isSaving || feedLoading}
                  >
                    {isSaving
                      ? "Hazırlanıyor..."
                      : feedEnabled
                        ? "Bağlantıyı yenile"
                        : "Bağlantı oluştur"}
                  </Button>
                </div>
              </div>
            ) : (
              <form
                className="modal-form"
                onSubmit={(event) => void saveMemberPermissions(event)}
              >
                <div className="selected-person">
                  {selectedMember && <MemberAvatar member={selectedMember} />}
                  <span>
                    <strong>{selectedMember?.name}</strong>
                    <span>{selectedMember?.email}</span>
                  </span>
                </div>
                <fieldset className="permission-options">
                  <legend>Erişim yetkileri</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={permissionForm.can_view_calendar}
                      onChange={(event) =>
                        setPermissionForm((current) => ({
                          ...current,
                          can_view_calendar: event.target.checked,
                        }))
                      }
                    />
                    Takvimi görüntüle
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={permissionForm.can_manage_programs}
                      onChange={(event) =>
                        setPermissionForm((current) => ({
                          ...current,
                          can_manage_programs: event.target.checked,
                        }))
                      }
                    />
                    Program ekle ve düzenle
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={permissionForm.can_manage_team}
                      onChange={(event) =>
                        setPermissionForm((current) => ({
                          ...current,
                          can_manage_team: event.target.checked,
                        }))
                      }
                    />
                    Kullanıcıları yönet ve davet et
                  </label>
                </fieldset>
                {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
                <div className="modal-actions">
                  <Button type="button" variant="outline" onClick={() => setModal(null)} disabled={isSaving}>
                    Vazgeç
                  </Button>
                  <Button type="submit" className="primary-action" disabled={isSaving}>
                    {isSaving ? "Kaydediliyor..." : <><Check size={16} /> Yetkileri kaydet</>}
                  </Button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </SidebarProvider>
  );
}
