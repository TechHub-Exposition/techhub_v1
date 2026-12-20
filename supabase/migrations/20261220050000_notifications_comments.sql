-- In-app notifications: comment replies and comments on your event (FR-NOTIF-5, #206).
--
-- AFTER INSERT trigger on public.comments. Coalesced while unread: at most one notification per
-- event per recipient per kind (notifications_user_dedupe_unread_idx,
-- 20261220010000_notifications.sql) - further comments bump count and created_at, and refresh the
-- newest commenter's name, via an explicit update-then-insert rather than private.notify's plain
-- insert-or-skip (the issue's own suggested alternative to a matching ON CONFLICT clause).
--
-- Never copies the comment body into params: it's untrusted, user-written text that can be hidden
-- later - the notification links to the event's comments instead.

create function private.comments_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_recipient uuid;
  v_kind text;
  v_name text;
  v_slug text;
  v_dedupe text;
begin
  if new.hidden or new.deleted_at is not null then
    return null;
  end if;

  if new.parent_id is not null then
    v_kind := 'comment.reply';
    select author_id into v_recipient from public.comments where id = new.parent_id;
  else
    v_kind := 'comment.on_your_event';
    select submitted_by into v_recipient from public.events where id = new.event_id;
  end if;

  if v_recipient is null or v_recipient = new.author_id
     or not exists (select 1 from public.profiles where id = v_recipient and deleted_at is null) then
    return null;
  end if;

  select coalesce(p.display_name, p.handle) into v_name from public.profiles p where p.id = new.author_id;
  select slug into v_slug from public.events where id = new.event_id;
  v_dedupe := v_kind || ':' || new.event_id::text || ':' || v_recipient::text;

  update public.notifications
  set count = count + 1, created_at = now(), params = jsonb_build_object('name', coalesce(v_name, 'Someone'))
  where user_id = v_recipient and dedupe_key = v_dedupe and read_at is null;

  if not found then
    insert into public.notifications (user_id, kind, params, link, event_id, dedupe_key)
    values (v_recipient, v_kind, jsonb_build_object('name', coalesce(v_name, 'Someone')),
      '/e/' || v_slug || '#comments', new.event_id, v_dedupe);
  end if;

  return null;
end;
$$;

create trigger comments_after_insert_notify after insert on public.comments
  for each row execute function private.comments_notify();

revoke execute on all functions in schema private, public from public;
