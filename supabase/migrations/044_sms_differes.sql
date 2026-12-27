-- File d'attente des SMS différés (ex. SMS de recommandation envoyé
-- 10 minutes après le SMS d'avis). Envoyés par le cron /api/cron/sms-differes.
create table if not exists sms_differes (
  id uuid primary key default gen_random_uuid(),
  motif text not null default 'recommandation',
  telephone text not null,
  -- Numéro normalisé (E.164) : sert à ne pas relancer deux fois le même client
  telephone_norm text not null,
  message text not null,
  intervention_id uuid references interventions(id) on delete set null,
  send_at timestamptz not null,
  statut text not null default 'planifie'
    check (statut in ('planifie','envoi','envoye','echec','annule')),
  tentatives integer not null default 0,
  envoye_at timestamptz,
  provider_message_id text,
  derniere_erreur text,
  created_at timestamptz not null default now()
);

create index if not exists sms_differes_echeance_idx on sms_differes (statut, send_at);
create index if not exists sms_differes_tel_idx on sms_differes (telephone_norm, motif, created_at);

alter table sms_differes enable row level security;

comment on table sms_differes is
  'SMS différés (recommandation après avis…), envoyés par le cron sms-differes.';
