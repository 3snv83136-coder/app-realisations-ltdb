-- Annulation d'un rendez-vous avec motif + marquage des retours SAV.
--  * motif_annulation / annulee_at : renseignés quand le client annule
--    (statut → 'annulee'), pour savoir pourquoi et quand.
--  * retour_sav : case à cocher « retour chez le client en SAV »,
--    utilisée par /statistiques pour compter les retours.

alter table public.interventions
  add column if not exists motif_annulation text,
  add column if not exists annulee_at timestamptz,
  add column if not exists retour_sav boolean not null default false;

comment on column public.interventions.motif_annulation is
  'Motif saisi lors de l''annulation du rendez-vous par le client';
comment on column public.interventions.annulee_at is
  'Date/heure à laquelle l''intervention est passée au statut annulee';
comment on column public.interventions.retour_sav is
  'Intervention = retour chez le client en SAV (statistiques du nombre de retours)';

create index if not exists interventions_retour_sav_idx
  on public.interventions (retour_sav) where retour_sav;
