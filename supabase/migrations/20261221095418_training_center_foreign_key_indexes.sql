create index if not exists training_center_instructors_created_by_user_id_idx
  on public.training_center_instructors(created_by_user_id);
create index if not exists training_courses_created_by_user_id_idx
  on public.training_courses(created_by_user_id);
