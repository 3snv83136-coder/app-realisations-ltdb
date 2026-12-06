-- Liens d'accès « collègue chemisage » : connexion par lien, limitée à l'onglet
-- Devis Chemisage. Le jeton n'est jamais stocké en clair (SHA-256).
create table if not exists acces_chemisage (
  id           uuid primary key default gen_random_uuid(),
  label        text not null,
  token_hash   text not null unique,
  actif        boolean not null default true,
  expires_at   timestamptz,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists acces_chemisage_created_idx on acces_chemisage (created_at desc);
alter table acces_chemisage enable row level security;
-- Accès uniquement côté serveur (service_role) : aucune policy publique.
