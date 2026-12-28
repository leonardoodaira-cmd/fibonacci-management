-- Central WhatsApp: concessão por posse de link (sem login individual).
-- O segredo do link é gerado fora do repositório e SOMENTE seu hash é armazenado.
-- Nenhum acesso anon é concedido diretamente às tabelas de conversas e mensagens.
create table if not exists public.wa_link_access (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (length(token_hash) = 64),
  label text not null default 'Equipe Fibonacci',
  active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.wa_link_access enable row level security;
revoke all on public.wa_link_access from anon, authenticated;

-- Registrar o hash SHA-256 do token criado de forma aleatória em etapa operacional.
-- Para revogar um link, execute:
-- update public.wa_link_access set active=false where token_hash='<sha256>';
