alter table public.partner_team_specialists
  drop constraint if exists partner_team_specialists_specialist_id_fkey;
alter table public.partner_team_specialists
  add constraint partner_team_specialists_specialist_id_fkey
  foreign key (specialist_id) references public.specialists(id) on delete cascade;
