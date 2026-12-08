drop policy if exists "workout sessions are private" on public.workout_sessions;
drop policy if exists "set logs are private" on public.set_logs;
drop policy if exists "weight logs are private" on public.weight_logs;
drop policy if exists "settings are private" on public.user_settings;

create policy "workout sessions are private" on public.workout_sessions
  for all using (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  )
  with check (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  );

create policy "set logs are private" on public.set_logs
  for all using (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  )
  with check (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  );

create policy "weight logs are private" on public.weight_logs
  for all using (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  )
  with check (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  );

create policy "settings are private" on public.user_settings
  for all using (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  )
  with check (
    auth.uid() = user_id
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'swaraje.maratha@gmail.com'
  );
