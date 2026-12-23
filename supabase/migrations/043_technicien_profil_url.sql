-- Fiche professionnelle publique du technicien (E-E-A-T) :
-- lien affiché dans le bloc « Intervention réalisée par … » des pages
-- réalisations et déclaré dans le JSON-LD (Article.author.url / sameAs).
alter table techniciens
  add column if not exists profil_url text;

comment on column techniciens.profil_url is
  'URL publique de la fiche professionnelle du technicien (page équipe du site, LinkedIn…)';
