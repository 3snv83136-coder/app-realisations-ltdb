-- Mode terrain choisi pour l'intervention :
--   sur_place : déroulé classique (photo avant → démarrer → photo après → rapport → …)
--   fin       : tout fait à la fin (rapport → … → devis → photos → envois)
-- NULL = pas encore choisi (écran de choix à l'ouverture du mode terrain).
alter table public.interventions
  add column if not exists terrain_mode text
  check (terrain_mode in ('sur_place', 'fin'));

comment on column public.interventions.terrain_mode is
  'Mode terrain : sur_place (photos au fil de l''eau) ou fin (tout à la fin, photos avant les envois).';
