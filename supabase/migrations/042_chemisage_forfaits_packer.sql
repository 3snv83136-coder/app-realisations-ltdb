-- Forfaits packer « tout compris » selon l'accès (prix fixés par le gérant).
insert into tarifs (type, label, prix_min, prix_max, unite, actif) values
  ('CHEMISAGE_FORFAIT_PACKER_FACILE',    'Forfait réparation au packer — accès facile',    990,  990,  'forfait', true),
  ('CHEMISAGE_FORFAIT_PACKER_MOYEN',     'Forfait réparation au packer — accès moyen',     1290, 1290, 'forfait', true),
  ('CHEMISAGE_FORFAIT_PACKER_DIFFICILE', 'Forfait réparation au packer — accès difficile', 1590, 1590, 'forfait', true)
on conflict (type) do nothing;
