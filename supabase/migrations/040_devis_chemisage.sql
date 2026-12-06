-- Devis Chemisage (réhabilitation de canalisations sans tranchée)

-- 1) Lignes de tarifs : créées à 0 € et DÉSACTIVÉES. Le gérant saisit ses prix
--    dans Réglages → Prestations puis les active. Aucun prix n'est inventé ici.
insert into tarifs (type, label, prix_min, prix_max, unite, actif) values
  ('CHEMISAGE_CONTINU_DN100', 'Chemisage continu DN 100 (gaine + résine)', 0, 0, 'metre', false),
  ('CHEMISAGE_CONTINU_DN125', 'Chemisage continu DN 125 (gaine + résine)', 0, 0, 'metre', false),
  ('CHEMISAGE_CONTINU_DN150', 'Chemisage continu DN 150 (gaine + résine)', 0, 0, 'metre', false),
  ('CHEMISAGE_CONTINU_DN200', 'Chemisage continu DN 200 (gaine + résine)', 0, 0, 'metre', false),
  ('CHEMISAGE_MANCHETTE_DN100', 'Manchette ponctuelle DN 100 (pose au packer)', 0, 0, 'u', false),
  ('CHEMISAGE_MANCHETTE_DN125', 'Manchette ponctuelle DN 125 (pose au packer)', 0, 0, 'u', false),
  ('CHEMISAGE_MANCHETTE_DN150', 'Manchette ponctuelle DN 150 (pose au packer)', 0, 0, 'u', false),
  ('CHEMISAGE_MANCHETTE_DN200', 'Manchette ponctuelle DN 200 (pose au packer)', 0, 0, 'u', false),
  ('CHEMISAGE_FRAISAGE_ROBOT', 'Fraisage robotisé (racines, dépôts durs, joints saillants)', 0, 0, 'forfait', false),
  ('CHEMISAGE_REOUVERTURE_BRANCHEMENT', 'Réouverture de branchement par robot', 0, 0, 'u', false),
  ('CHEMISAGE_INSTALLATION', 'Installation de chantier chemisage (amenée, repli, protections)', 0, 0, 'forfait', false)
on conflict (type) do nothing;

-- 2) Paramètres modifiables sans code
insert into parametres (cle, valeur, description) values
  ('GARANTIE_CHEMISAGE_ANS', '10', 'Durée (années) de la garantie contractuelle sur la zone chemisée — devis chemisage'),
  ('MENTION_RESPONSABILITE_CHEMISAGE',
   'Le chemisage constitue une réparation d''une canalisation existante, sans création d''ouvrage neuf : il relève de notre responsabilité civile professionnelle et n''entre pas dans le champ de la garantie décennale (art. 1792 et suivants du Code civil).',
   'Mention responsabilité imprimée sur les devis chemisage (à faire valider par l''assureur)')
on conflict (cle) do nothing;

-- 3) Banque d'images de réalisations chemisage (photos du gérant)
create table if not exists chemisage_realisations (
  id         uuid primary key default gen_random_uuid(),
  url        text not null,
  legende    text not null default '',
  categorie  text not null default 'gaine'
             check (categorie in ('gaine', 'manchette', 'branchement', 'reception', 'chantier')),
  created_at timestamptz not null default now()
);
create index if not exists chemisage_realisations_created_idx on chemisage_realisations (created_at desc);
alter table chemisage_realisations enable row level security;
-- Accès uniquement côté serveur (service_role) : aucune policy publique.
