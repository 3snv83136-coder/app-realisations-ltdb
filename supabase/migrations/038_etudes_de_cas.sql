-- Études de cas générées depuis un rapport d'intervention.
--  * Une étude de cas par intervention (régénérable).
--  * statut : 'brouillon' (visible seulement dans le back-office)
--             ou 'publiee' (envoyée au site, /etudes-de-cas/<slug>).
--  * duree : seule saisie possible du technicien, facultative, utilisée
--    quand le rapport ne contient pas déjà la durée.
--  * contenu / html / jsonld : instantané de la génération (ce qui est
--    prévisualisé est exactement ce qui est publié).

create table if not exists public.etudes_de_cas (
  id uuid primary key default gen_random_uuid(),
  intervention_id uuid not null unique references public.interventions(id) on delete cascade,
  statut text not null default 'brouillon'
    check (statut in ('brouillon', 'publiee')),
  slug text not null unique,
  titre text not null,
  duree text,
  contenu jsonb not null,
  html text not null,
  jsonld jsonb not null,
  publiee_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists etudes_de_cas_statut_idx on public.etudes_de_cas (statut);

drop trigger if exists etudes_de_cas_set_updated_at on public.etudes_de_cas;
create trigger etudes_de_cas_set_updated_at before update on public.etudes_de_cas
  for each row execute function set_updated_at();

-- Table 100 % back-office : accès via service_role uniquement (cf. 032).
alter table public.etudes_de_cas enable row level security;

comment on table public.etudes_de_cas is
  'Études de cas (page structurée + JSON-LD Article) générées depuis le rapport d''intervention';
comment on column public.etudes_de_cas.duree is
  'Durée saisie facultativement par le technicien si absente du rapport';
