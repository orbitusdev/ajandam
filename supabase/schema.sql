create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  email text not null check (char_length(email) between 3 and 254),
  role text not null default 'member' check (role in ('owner', 'member')),
  color text not null default '#5d6cdb',
  can_view_calendar boolean not null default true,
  can_manage_programs boolean not null default false,
  can_manage_team boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.team_members
  add column if not exists user_id uuid references auth.users (id) on delete cascade,
  add column if not exists can_view_calendar boolean not null default true,
  add column if not exists can_manage_programs boolean not null default false,
  add column if not exists can_manage_team boolean not null default false;

create unique index if not exists team_members_user_id_unique
  on public.team_members (user_id)
  where user_id is not null;

create unique index if not exists team_members_team_email_unique
  on public.team_members (team_id, lower(email));

update public.team_members as member
set user_id = team.owner_id,
    can_view_calendar = true,
    can_manage_programs = true,
    can_manage_team = true
from public.teams as team
where member.team_id = team.id
  and member.role = 'owner'
  and member.user_id is null;

create table if not exists public.program_labels (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  constraint program_labels_team_id_id_unique unique (team_id, id)
);

create unique index if not exists program_labels_team_name_unique
  on public.program_labels (team_id, lower(name));

insert into public.program_labels (team_id, name, sort_order)
select team.id, lesson.number::text || '.Ders', lesson.number
from public.teams as team
cross join generate_series(1, 10) as lesson(number)
on conflict do nothing;

create or replace function public.create_default_program_labels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.program_labels (team_id, name, sort_order)
  select new.id, lesson.number::text || '.Ders', lesson.number
  from generate_series(1, 10) as lesson(number)
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists create_default_program_labels_after_team on public.teams;
create trigger create_default_program_labels_after_team
  after insert on public.teams
  for each row execute procedure public.create_default_program_labels();

create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  program_date date not null,
  start_time time not null,
  end_time time not null,
  related_person text check (related_person is null or char_length(related_person) <= 120),
  label_ids uuid[] not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint program_end_after_start check (end_time > start_time)
);

alter table public.programs
  add column if not exists label_ids uuid[] not null default '{}',
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'programs'
      and column_name = 'label_id'
  ) then
    execute $migration$
      update public.programs
      set label_ids = case
        when label_id = any(label_ids) then label_ids
        else array_append(label_ids, label_id)
      end
      where label_id is not null
    $migration$;
  end if;
end;
$$;

alter table public.programs
  drop constraint if exists programs_team_label_fkey,
  drop column if exists label_id;

create or replace function public.validate_program_label_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.label_ids := coalesce(new.label_ids, '{}'::uuid[]);

  if exists (
    select 1
    from unnest(new.label_ids) as selected(label_id)
    group by selected.label_id
    having count(*) > 1
  ) then
    raise exception 'Program labels must be unique.';
  end if;

  if exists (
    select 1
    from unnest(new.label_ids) as selected(label_id)
    where not exists (
      select 1
      from public.program_labels as label
      where label.id = selected.label_id
        and label.team_id = new.team_id
    )
  ) then
    raise exception 'Program labels must belong to the same team.';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_program_label_ids_before_write on public.programs;
create trigger validate_program_label_ids_before_write
  before insert or update on public.programs
  for each row execute procedure public.validate_program_label_ids();

create or replace function public.remove_deleted_program_label()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.programs
  set label_ids = array_remove(label_ids, old.id)
  where team_id = old.team_id
    and old.id = any(label_ids);
  return old;
end;
$$;

drop trigger if exists remove_deleted_program_label_after_delete on public.program_labels;
create trigger remove_deleted_program_label_after_delete
  after delete on public.program_labels
  for each row execute procedure public.remove_deleted_program_label();

create table if not exists public.team_calendar_feeds (
  team_id uuid primary key references public.teams (id) on delete cascade,
  token_hash text unique,
  token_ciphertext text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  constraint team_calendar_feeds_active_token_check
    check (
      not is_active
      or (token_hash is not null and token_ciphertext is not null)
    )
);

alter table public.team_calendar_feeds enable row level security;

create index if not exists programs_team_date_start_idx
  on public.programs (team_id, program_date, start_time);

create index if not exists programs_team_creator_date_idx
  on public.programs (team_id, created_by, program_date, start_time);

create or replace function public.set_program_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_program_updated_at_before_update on public.programs;
create trigger set_program_updated_at_before_update
  before update on public.programs
  for each row execute procedure public.set_program_updated_at();

create or replace function public.set_program_creator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_by := (select auth.uid());
    elsif new.created_by is distinct from old.created_by then
      raise exception 'Program creator cannot be changed';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists set_program_creator_before_write on public.programs;
create trigger set_program_creator_before_write
  before insert or update on public.programs
  for each row execute procedure public.set_program_creator();

create or replace function public.is_team_owner(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams as team
    where team.id = target_team_id
      and team.owner_id = (select auth.uid())
  );
$$;

create or replace function public.has_team_permission(
  target_team_id uuid,
  requested_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members as member
    where member.team_id = target_team_id
      and member.user_id = (select auth.uid())
      and case requested_permission
        when 'can_view_calendar' then member.can_view_calendar
        when 'can_manage_programs' then member.can_manage_programs
        when 'can_manage_team' then member.can_manage_team
        else false
      end
  );
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.program_labels enable row level security;
alter table public.programs enable row level security;

drop policy if exists "Owners can read their team" on public.teams;
drop policy if exists "Team users can read their team" on public.teams;
create policy "Team users can read their team"
  on public.teams for select
  using (
    public.is_team_owner(id)
    or public.has_team_permission(id, 'can_view_calendar')
    or public.has_team_permission(id, 'can_manage_programs')
    or public.has_team_permission(id, 'can_manage_team')
  );

drop policy if exists "Owners can read team members" on public.team_members;
drop policy if exists "Team users can read permitted team members" on public.team_members;
create policy "Team users can read permitted team members"
  on public.team_members for select
  using (
    user_id = (select auth.uid())
    or public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_team')
  );

drop policy if exists "Owners can add team members" on public.team_members;
drop policy if exists "Team managers can add team members" on public.team_members;

drop policy if exists "Owners can update non-owner team members" on public.team_members;
drop policy if exists "Team managers can update non-owner team members" on public.team_members;

drop policy if exists "Owners can remove non-owner team members" on public.team_members;
drop policy if exists "Team managers can remove non-owner team members" on public.team_members;
create policy "Team managers can remove non-owner team members"
  on public.team_members for delete
  using (
    role = 'member'
    and user_id is distinct from (select auth.uid())
    and (
      public.is_team_owner(team_id)
      or public.has_team_permission(team_id, 'can_manage_team')
    )
  );

drop policy if exists "Team users can read program labels" on public.program_labels;
create policy "Team users can read program labels"
  on public.program_labels for select
  using (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_view_calendar')
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

drop policy if exists "Program managers can add program labels" on public.program_labels;
create policy "Program managers can add program labels"
  on public.program_labels for insert
  with check (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

drop policy if exists "Program managers can update program labels" on public.program_labels;
create policy "Program managers can update program labels"
  on public.program_labels for update
  using (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  )
  with check (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

drop policy if exists "Program managers can remove program labels" on public.program_labels;
create policy "Program managers can remove program labels"
  on public.program_labels for delete
  using (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

drop policy if exists "Owners can read programs" on public.programs;
drop policy if exists "Team users can read programs" on public.programs;
create policy "Team users can read programs"
  on public.programs for select
  using (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_view_calendar')
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

drop policy if exists "Owners can add programs" on public.programs;
drop policy if exists "Team users can add programs" on public.programs;
create policy "Team users can add programs"
  on public.programs for insert
  with check (
    created_by = (select auth.uid())
    and (
      public.is_team_owner(team_id)
      or public.has_team_permission(team_id, 'can_manage_programs')
    )
  );

drop policy if exists "Owners can update programs" on public.programs;
drop policy if exists "Team users can update programs" on public.programs;
create policy "Team users can update programs"
  on public.programs for update
  using (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  )
  with check (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

drop policy if exists "Owners can remove programs" on public.programs;
drop policy if exists "Team users can remove programs" on public.programs;
create policy "Team users can remove programs"
  on public.programs for delete
  using (
    public.is_team_owner(team_id)
    or public.has_team_permission(team_id, 'can_manage_programs')
  );

create or replace function public.create_team_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_team_id uuid;
  member_name text;
begin
  if (coalesce(new.raw_user_meta_data, '{}'::jsonb) ? 'invitation_id') then
    return new;
  end if;

  member_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    split_part(new.email, '@', 1)
  );

  insert into public.teams (owner_id, name)
  values (new.id, 'Takvimim')
  returning id into new_team_id;

  insert into public.team_members (
    team_id,
    user_id,
    name,
    email,
    role,
    color,
    can_view_calendar,
    can_manage_programs,
    can_manage_team
  )
  values (
    new_team_id,
    new.id,
    member_name,
    new.email,
    'owner',
    '#5d6cdb',
    true,
    true,
    true
  );

  return new;
end;
$$;

drop trigger if exists create_team_after_signup on auth.users;
create trigger create_team_after_signup
  after insert on auth.users
  for each row execute procedure public.create_team_for_new_user();
