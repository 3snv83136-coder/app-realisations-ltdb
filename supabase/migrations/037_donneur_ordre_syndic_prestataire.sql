-- Intervention commandée par un syndic ou un prestataire de service :
-- la facture est adressée au donneur d'ordre et affiche en grand le lieu
-- d'intervention (client final) ; le rapport passe en version technique.

alter table public.interventions
  add column if not exists donneur_ordre_type text,
  add column if not exists reference_ordre text;

alter table public.interventions
  drop constraint if exists interventions_donneur_ordre_type_check;

alter table public.interventions
  add constraint interventions_donneur_ordre_type_check
  check (donneur_ordre_type is null or donneur_ordre_type in ('syndic', 'prestataire'));

comment on column public.interventions.donneur_ordre_type is
  'syndic | prestataire : intervention commandée par un donneur d''ordre (facturé), distinct du client sur place';
comment on column public.interventions.reference_ordre is
  'N° d''ordre de service / bon de commande du donneur d''ordre, repris sur la facture et le rapport';
