-- FR-PRO-2, FR-PRO-3: the onboarding handle choice is exempt from the 30-day limit, once.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('15000000-0000-4000-8000-000000000001', 'dina@test.local', '{"full_name": "Dina Silva"}'),
  ('15000000-0000-4000-8000-000000000002', 'eran@test.local', '{"full_name": "Eran Fernando"}');

-- Dina completes onboarding with a new handle.
select set_config('request.jwt.claims', '{"sub": "15000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ update public.profiles set handle = 'dina_lk', onboarded_at = now(), age_confirmed_at = now()
                   where id = auth.uid() $$, 'picking a handle while completing onboarding works');
select is((select handle_changed_at from public.profiles where id = auth.uid()), null,
  'the onboarding handle choice does not start the 30-day clock');
select lives_ok($$ update public.profiles set handle = 'dina_silva_lk' where id = auth.uid() $$,
  'one more change right after onboarding works (fix a typo)');
select isnt((select handle_changed_at from public.profiles where id = auth.uid()), null,
  'that change starts the clock');
select throws_ok($$ update public.profiles set handle = 'dina_three' where id = auth.uid() $$,
  'P0001', 'rate_limited', 'a further change within 30 days is limited');

-- onboarded_at is sticky: clearing it and onboarding again gives no new free change.
select lives_ok($$ update public.profiles set onboarded_at = null where id = auth.uid() $$, 'clearing onboarded_at is ignored');
select isnt((select onboarded_at from public.profiles where id = auth.uid()), null, 'onboarded_at stays set');
select throws_ok($$ update public.profiles set handle = 'dina_four', onboarded_at = now() where id = auth.uid() $$,
  'P0001', 'rate_limited', 're-sending onboarded_at does not exempt a handle change');
select throws_ok($$ update public.profiles set handle = 'admin_dina' where id = auth.uid() $$,
  '22023', 'reserved_handle', 'reserved handles are still refused');
reset role;

-- Eran never onboards: no free changes without completing onboarding.
select set_config('request.jwt.claims', '{"sub": "15000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ update public.profiles set handle = 'admin_eran', onboarded_at = now() where id = auth.uid() $$,
  '22023', 'reserved_handle', 'the onboarding exemption does not skip the reserved list');
select lives_ok($$ update public.profiles set handle = 'eran_one' where id = auth.uid() $$, 'a change before onboarding');
select throws_ok($$ update public.profiles set handle = 'eran_two' where id = auth.uid() $$,
  'P0001', 'rate_limited', 'changes before onboarding are limited as before');
select lives_ok($$ update public.profiles set handle = 'eran_three', onboarded_at = now() where id = auth.uid() $$,
  'the onboarding update itself may still change the handle');
reset role;

select * from finish();
rollback;
