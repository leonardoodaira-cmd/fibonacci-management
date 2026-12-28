-- Fibonacci Management · WhatsApp Central
-- Preparação aditiva: não importa nem altera históricos de pacientes.
-- A área WhatsApp exige login individual via Supabase Auth e RLS.

create table if not exists public.wa_departments (
  slug text primary key,
  name text not null,
  sort_order integer not null default 0,
  active boolean not null default true,
  constraint wa_departments_slug_format check (slug ~ '^[a-z_-]{3,40}$')
);

insert into public.wa_departments (slug, name, sort_order) values
('triagem','Triagem',0),
('agendamentos','Agendamentos',1),
('financeiro','Financeiro',2),
('comercial','Lentes em porcelana / Comercial',3),
('clinico','Atendimento clínico',4),
('cursos','Cursos e mentorias',5),
('administrativo','Administrativo',6)
on conflict (slug) do nothing;

create table if not exists public.wa_memberships (
  user_id uuid not null references public.staff(user_id) on delete cascade,
  department_slug text not null references public.wa_departments(slug),
  display_name text not null check (char_length(trim(display_name)) between 2 and 100),
  can_manage boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, department_slug)
);

create table if not exists public.wa_conversations (
  id uuid primary key default gen_random_uuid(),
  wa_id text not null unique check (wa_id ~ '^[0-9]{8,20}$'),
  contact_name text not null default 'Contato do WhatsApp',
  department_slug text not null default 'triagem' references public.wa_departments(slug),
  assigned_to uuid references public.staff(user_id) on delete set null,
  status text not null default 'open' check (status in ('open','closed')),
  last_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists wa_conversations_department_recent
  on public.wa_conversations (department_slug, last_message_at desc);

create table if not exists public.wa_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.wa_conversations(id) on delete cascade,
  external_id text unique,
  direction text not null check (direction in ('inbound','outbound','echo')),
  message_type text not null default 'text',
  body text not null default '',
  status text not null default 'received',
  sent_by uuid references public.staff(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists wa_messages_conversation_recent
  on public.wa_messages (conversation_id, created_at desc);

alter table public.wa_departments enable row level security;
alter table public.wa_memberships enable row level security;
alter table public.wa_conversations enable row level security;
alter table public.wa_messages enable row level security;

revoke all on public.wa_departments, public.wa_memberships,
  public.wa_conversations, public.wa_messages from anon;
revoke all on public.wa_departments, public.wa_memberships,
  public.wa_conversations, public.wa_messages from authenticated;
grant select on public.wa_departments to authenticated;
grant select, insert, update, delete on public.wa_memberships to authenticated;
grant select on public.wa_conversations to authenticated;
grant update (department_slug, assigned_to, status) on public.wa_conversations to authenticated;
grant select on public.wa_messages to authenticated;

-- Verificação de administrador em staff, que possui entrada por usuário autenticado.
-- Nenhuma política concede leitura pública ou por link sem sessão.
create policy "wa_dept_staff_read" on public.wa_departments
  for select to authenticated
  using (exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid())
  ));

create policy "wa_memberships_read" on public.wa_memberships
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin')
  );

create policy "wa_memberships_admin_insert" on public.wa_memberships
  for insert to authenticated
  with check (exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin'));

create policy "wa_memberships_admin_update" on public.wa_memberships
  for update to authenticated
  using (exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin'))
  with check (exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin'));

create policy "wa_memberships_admin_delete" on public.wa_memberships
  for delete to authenticated
  using (exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin'));

create policy "wa_conversations_staff_read" on public.wa_conversations
  for select to authenticated
  using (
    exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin')
    or exists (
      select 1 from public.wa_memberships m
      where m.user_id = (select auth.uid()) and m.department_slug = wa_conversations.department_slug
    )
  );

create policy "wa_conversations_staff_update" on public.wa_conversations
  for update to authenticated
  using (
    exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin')
    or exists (
      select 1 from public.wa_memberships m
      where m.user_id = (select auth.uid()) and m.department_slug = wa_conversations.department_slug
    )
  )
  with check (
    exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin')
    or exists (
      select 1 from public.wa_memberships m
      where m.user_id = (select auth.uid()) and m.department_slug = wa_conversations.department_slug
      and (wa_conversations.assigned_to is null or wa_conversations.assigned_to = (select auth.uid()))
    )
  );

create policy "wa_messages_staff_read" on public.wa_messages
  for select to authenticated
  using (exists (
    select 1 from public.wa_conversations c
    where c.id = wa_messages.conversation_id
      and (
        exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.role = 'admin')
        or exists (
          select 1 from public.wa_memberships m
          where m.user_id = (select auth.uid()) and m.department_slug = c.department_slug
        )
      )
  ));

-- Seed administrativo: não concede acesso a funcionários sem autenticação.
insert into public.wa_memberships (user_id, department_slug, display_name, can_manage)
select s.user_id, d.slug, 'Administrador Fibonacci', true
from public.staff s cross join public.wa_departments d
where s.role = 'admin'
on conflict (user_id, department_slug) do nothing;
