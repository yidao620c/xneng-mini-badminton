-- 飞熊羽毛球 - WorkBuddy Cloud Service (PostgreSQL) 建库迁移脚本
-- 说明：包含 6 张核心表、1 个名额统计视图、RLS 策略、列级最小权限授权与 7 个事务 RPC。
-- 执行方式：通过 WorkBuddy 云服务数据库管理接口（exec_sql, mode=migrate）逐条执行。

-- 1. 核心表（owner_id / user_id / created_by 均为 text，与 auth.uid() 返回类型一致）
CREATE TABLE public.profiles (
  owner_id    text PRIMARY KEY DEFAULT auth.uid(),
  nickname    text,
  avatar_path text,
  level       text DEFAULT '新手入门',
  city        text,
  bio         text,
  gender      text CONSTRAINT profiles_gender_check CHECK (gender IS NULL OR gender IN ('male', 'female')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.profiles IS '用户资料';
-- 昵称全局唯一（NULL 不参与唯一约束；群主通过昵称区分报名球友）
CREATE UNIQUE INDEX IF NOT EXISTS profiles_nickname_unique ON public.profiles (nickname);

CREATE TABLE public.clubs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text NOT NULL,
  owner_id       text NOT NULL DEFAULT auth.uid(),
  city           text,
  intro          text,
  logo_path      text,
  contact_wechat text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.clubs IS '羽毛球俱乐部';

CREATE TABLE public.venues (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  address    text,
  district   text,
  latitude   double precision,
  longitude  double precision,
  created_by text NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.venues IS '球馆地点';

CREATE TABLE public.activities (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id           bigint NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  owner_id          text NOT NULL DEFAULT auth.uid(),
  venue_id          bigint REFERENCES public.venues(id),
  title             text NOT NULL,
  cover_path        text,
  description       text,
  start_time        timestamptz NOT NULL,
  end_time          timestamptz NOT NULL,
  capacity          integer NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  fee_cents         integer NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  pay_wechat        text,
  level_requirement text DEFAULT '不限等级',
  status            text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'cancelled')),
  is_demo           boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.activities IS '羽毛球活动';

CREATE TABLE public.registrations (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id    bigint NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  user_id        text NOT NULL DEFAULT auth.uid(),
  user_nickname  text,
  user_avatar    text,
  user_level     text,
  user_gender    text CONSTRAINT registrations_user_gender_check CHECK (user_gender IS NULL OR user_gender IN ('male', 'female')),
  status         text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'waitlist', 'cancelled')),
  waitlist_no    integer,
  amount_cents   integer NOT NULL DEFAULT 0,
  pay_status     text NOT NULL DEFAULT 'free' CHECK (pay_status IN ('free', 'unpaid', 'paid', 'refund_pending', 'refunded', 'unpaid_closed')),
  note           text,
  cancel_reason  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.registrations IS '报名与候补记录';

CREATE TABLE public.refunds (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  registration_id bigint NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  activity_id    bigint NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  user_id        text NOT NULL,
  amount_cents   integer NOT NULL DEFAULT 0,
  reason         text,
  status         text NOT NULL DEFAULT 'pending_offline' CHECK (status IN ('pending_offline', 'offline_done')),
  remark         text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.refunds IS '线下退款对账单';

-- 2. 索引与约束
CREATE INDEX activities_start_time_idx ON public.activities (start_time);
CREATE INDEX clubs_owner_id_idx ON public.clubs (owner_id);
CREATE UNIQUE INDEX registrations_active_unique ON public.registrations (activity_id, user_id) WHERE status IN ('confirmed', 'waitlist');
CREATE INDEX registrations_activity_status_idx ON public.registrations (activity_id, status);
CREATE INDEX registrations_user_idx ON public.registrations (user_id, created_at DESC);
CREATE UNIQUE INDEX refunds_one_pending_per_reg ON public.refunds (registration_id) WHERE status = 'pending_offline';
CREATE INDEX refunds_activity_idx ON public.refunds (activity_id);

-- 3. 名额统计视图（游客可读聚合人数）
CREATE OR REPLACE VIEW public.activity_seat_stats AS
SELECT a.id AS activity_id,
       COUNT(r.id) FILTER (WHERE r.status = 'confirmed')::bigint AS confirmed_count,
       COUNT(r.id) FILTER (WHERE r.status = 'waitlist')::bigint AS waitlist_count
FROM public.activities a
LEFT JOIN public.registrations r ON r.activity_id = a.id AND r.status IN ('confirmed', 'waitlist')
GROUP BY a.id;

-- 4. RLS 与最小权限 GRANT（新表平台默认开启 RLS 并收回权限；以下为显式最小授权）
-- 重新执行前可先 ENABLE ROW LEVEL SECURITY 确保开启（对已有数据的表请确认无锁表影响）。
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles FOR SELECT TO authenticated USING (owner_id = auth.uid());
GRANT SELECT ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS clubs_select_all ON public.clubs;
DROP POLICY IF EXISTS clubs_insert_own ON public.clubs;
DROP POLICY IF EXISTS clubs_update_own ON public.clubs;
CREATE POLICY clubs_select_all ON public.clubs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY clubs_insert_own ON public.clubs FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY clubs_update_own ON public.clubs FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
GRANT SELECT ON TABLE public.clubs TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.clubs TO authenticated;

DROP POLICY IF EXISTS venues_select_all ON public.venues;
DROP POLICY IF EXISTS venues_insert_auth ON public.venues;
CREATE POLICY venues_select_all ON public.venues FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY venues_insert_auth ON public.venues FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
GRANT SELECT ON TABLE public.venues TO anon, authenticated;
GRANT INSERT ON TABLE public.venues TO authenticated;

DROP POLICY IF EXISTS activities_select_all ON public.activities;
DROP POLICY IF EXISTS activities_insert_own_club ON public.activities;
DROP POLICY IF EXISTS activities_update_owner ON public.activities;
CREATE POLICY activities_select_all ON public.activities FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY activities_insert_own_club ON public.activities FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_id AND c.owner_id = auth.uid()));
CREATE POLICY activities_update_owner ON public.activities FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
GRANT SELECT ON TABLE public.activities TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.activities TO authenticated;

DROP POLICY IF EXISTS registrations_select_all ON public.registrations;
CREATE POLICY registrations_select_all ON public.registrations FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON TABLE public.registrations TO anon, authenticated;
-- 报名的写入只能走下方 SECURITY DEFINER RPC，不向客户端开放直接 INSERT/UPDATE/DELETE

DROP POLICY IF EXISTS refunds_select_own_or_owner ON public.refunds;
CREATE POLICY refunds_select_own_or_owner ON public.refunds FOR SELECT TO authenticated USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.activities a WHERE a.id = refunds.activity_id AND a.owner_id = auth.uid()));
GRANT SELECT ON TABLE public.refunds TO authenticated;

GRANT SELECT ON TABLE public.activity_seat_stats TO anon, authenticated;

-- 5. 内部候补递补函数（不开放给客户端角色直接调用）
CREATE OR REPLACE FUNCTION public._promote_waitlist(p_activity_id bigint)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_cap integer; v_conf integer; v_promoted integer := 0; v_next_id bigint;
BEGIN
  SELECT capacity INTO v_cap FROM public.activities WHERE id = p_activity_id FOR UPDATE;
  IF v_cap IS NULL THEN RETURN 0; END IF;
  LOOP
    SELECT COUNT(*) INTO v_conf FROM public.registrations WHERE activity_id = p_activity_id AND status = 'confirmed';
    EXIT WHEN v_conf >= v_cap;
    SELECT id INTO v_next_id FROM public.registrations WHERE activity_id = p_activity_id AND status = 'waitlist' ORDER BY waitlist_no ASC NULLS LAST, created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED;
    EXIT WHEN NOT FOUND;
    UPDATE public.registrations SET status = 'confirmed', waitlist_no = NULL,
      pay_status = CASE WHEN pay_status = 'paid' THEN 'paid' WHEN amount_cents > 0 THEN 'unpaid' ELSE 'free' END,
      updated_at = now() WHERE id = v_next_id;
    v_promoted := v_promoted + 1;
  END LOOP;
  WITH ordered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY waitlist_no ASC NULLS LAST, created_at ASC) AS rn
    FROM public.registrations WHERE activity_id = p_activity_id AND status = 'waitlist'
  )
  UPDATE public.registrations r SET waitlist_no = o.rn FROM ordered o WHERE r.id = o.id AND r.waitlist_no IS DISTINCT FROM o.rn;
  RETURN v_promoted;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public._promote_waitlist(bigint) FROM PUBLIC, anon, authenticated;

-- 6. 前端调用的业务 RPC（仅授权 authenticated，函数内部校验归属与状态）
-- 内部工具：生成全局唯一的随机中文昵称（不对外开放）
CREATE OR REPLACE FUNCTION public._random_chinese_nickname()
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_prefixes text[] := ARRAY['追风','凌云','疾风','轻羽','破晓','飞虹','逐日','惊鸿','凌风','踏雪','星河','赤羽','青羽','白羽','劲羽','飞驰','跃动','锋芒','酷羽','悦动','灵羽','翔宇'];
  v_names text[] := ARRAY['球友','羽者','扣杀王','小飞侠','球痴','剑客','猎手','旋风','高手','达人','小将','骑士','少侠','健将','飞人','球手'];
  v_candidate text;
BEGIN
  FOR i IN 1..200 LOOP
    v_candidate := v_prefixes[1 + floor(random() * array_length(v_prefixes, 1))::int]
                || v_names[1 + floor(random() * array_length(v_names, 1))::int]
                || lpad(floor(random() * 10000)::int::text, 4, '0');
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE nickname = v_candidate) THEN
      RETURN v_candidate;
    END IF;
  END LOOP;
  RETURN '羽友' || to_char(clock_timestamp(), 'HH24MISSMS');
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public._random_chinese_nickname() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ensure_my_profile()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid text := auth.uid();
  v_nick text;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再操作'; END IF;
  PERFORM pg_advisory_xact_lock(76102, hashtext(v_uid));
  SELECT nickname INTO v_nick FROM public.profiles WHERE owner_id = v_uid;
  IF v_nick IS NULL OR btrim(v_nick) = '' THEN
    v_nick := public._random_chinese_nickname();
    INSERT INTO public.profiles (owner_id, nickname, updated_at)
    VALUES (v_uid, v_nick, now())
    ON CONFLICT (owner_id) DO UPDATE SET nickname = EXCLUDED.nickname, updated_at = now();
    RETURN jsonb_build_object('ok', true, 'nickname', v_nick, 'created', true);
  END IF;
  RETURN jsonb_build_object('ok', true, 'nickname', v_nick, 'created', false);
END;
$fn$;

DROP FUNCTION IF EXISTS public.upsert_my_profile(text, text, text, text, text);
CREATE OR REPLACE FUNCTION public.upsert_my_profile(p_nickname text, p_avatar_path text, p_level text, p_city text, p_bio text, p_gender text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid text := auth.uid();
  v_nick text;
  v_old_nick text;
  v_old_gender text;
  v_gender text;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再保存资料'; END IF;
  SELECT nickname, gender INTO v_old_nick, v_old_gender FROM public.profiles WHERE owner_id = v_uid FOR UPDATE;

  v_nick := btrim(COALESCE(p_nickname, ''));
  IF v_nick = '' THEN
    IF v_old_nick IS NOT NULL AND btrim(v_old_nick) <> '' THEN
      v_nick := btrim(v_old_nick);
    ELSE
      v_nick := public._random_chinese_nickname();
    END IF;
  END IF;

  IF char_length(v_nick) > 32 THEN
    RAISE EXCEPTION '昵称最长 32 个字，请精简后再保存';
  END IF;
  IF position(E'\n' in v_nick) > 0 OR position(E'\r' in v_nick) > 0 OR position(E'\t' in v_nick) > 0 THEN
    RAISE EXCEPTION '昵称不能包含换行符';
  END IF;

  IF p_gender IS NULL OR btrim(p_gender) = '' THEN
    v_gender := v_old_gender;
  ELSIF btrim(p_gender) IN ('male', '男') THEN
    v_gender := 'male';
  ELSIF btrim(p_gender) IN ('female', '女') THEN
    v_gender := 'female';
  ELSE
    RAISE EXCEPTION '性别参数不正确';
  END IF;

  PERFORM pg_advisory_xact_lock(76101, hashtext(v_nick));
  IF EXISTS (SELECT 1 FROM public.profiles WHERE nickname = v_nick AND owner_id <> v_uid) THEN
    RAISE EXCEPTION '昵称「%」已被其他球友使用，请换一个试试', v_nick;
  END IF;

  BEGIN
    INSERT INTO public.profiles (owner_id, nickname, avatar_path, level, city, bio, gender, updated_at)
    VALUES (v_uid, v_nick, p_avatar_path, COALESCE(p_level, '新手入门'), p_city, p_bio, v_gender, now())
    ON CONFLICT (owner_id) DO UPDATE SET nickname = EXCLUDED.nickname, avatar_path = EXCLUDED.avatar_path, level = EXCLUDED.level, city = EXCLUDED.city, bio = EXCLUDED.bio, gender = EXCLUDED.gender, updated_at = now();
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION '昵称「%」已被其他球友使用，请换一个试试', v_nick;
  END;

  IF v_old_nick IS DISTINCT FROM v_nick THEN
    UPDATE public.registrations SET user_nickname = v_nick WHERE user_id = v_uid;
  END IF;
  IF v_old_gender IS DISTINCT FROM v_gender THEN
    UPDATE public.registrations SET user_gender = v_gender WHERE user_id = v_uid;
  END IF;

  RETURN jsonb_build_object('ok', true, 'nickname', v_nick, 'gender', v_gender, 'message', '资料已保存');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.enroll_activity(p_activity_id bigint, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid text := auth.uid(); v_act public.activities%ROWTYPE;
  v_nick text; v_avatar text; v_level text; v_gender text;
  v_conf integer; v_wait_max integer; v_status text; v_wait_no integer; v_pay text; v_reg_id bigint; v_msg text;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先使用微信授权登录后再报名'; END IF;
  SELECT * INTO v_act FROM public.activities WHERE id = p_activity_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '活动不存在'; END IF;
  IF v_act.status <> 'published' THEN RAISE EXCEPTION '活动已取消，无法报名'; END IF;
  IF v_act.start_time <= now() THEN RAISE EXCEPTION '活动已开始，无法继续报名'; END IF;
  IF EXISTS (SELECT 1 FROM public.registrations WHERE activity_id = p_activity_id AND user_id = v_uid AND status IN ('confirmed','waitlist')) THEN
    RAISE EXCEPTION '你已报名或正在候补中，请勿重复提交';
  END IF;
  SELECT nickname, avatar_path, level, gender INTO v_nick, v_avatar, v_level, v_gender FROM public.profiles WHERE owner_id = v_uid;
  IF v_nick IS NULL OR btrim(v_nick) = '' THEN
    v_nick := public._random_chinese_nickname();
    INSERT INTO public.profiles (owner_id, nickname, updated_at) VALUES (v_uid, v_nick, now())
    ON CONFLICT (owner_id) DO UPDATE SET nickname = EXCLUDED.nickname, updated_at = now();
  END IF;
  SELECT COUNT(*) INTO v_conf FROM public.registrations WHERE activity_id = p_activity_id AND status = 'confirmed';
  SELECT COALESCE(MAX(waitlist_no), 0) INTO v_wait_max FROM public.registrations WHERE activity_id = p_activity_id AND status = 'waitlist';
  v_pay := CASE WHEN v_act.fee_cents > 0 THEN 'unpaid' ELSE 'free' END;
  IF v_conf < v_act.capacity THEN
    v_status := 'confirmed'; v_wait_no := NULL; v_msg := '报名成功';
  ELSE
    v_status := 'waitlist'; v_wait_no := v_wait_max + 1; v_msg := '名额已满，已为你登记候补（第 ' || v_wait_no || ' 位）';
  END IF;
  INSERT INTO public.registrations (activity_id, user_id, user_nickname, user_avatar, user_level, user_gender, status, waitlist_no, amount_cents, pay_status, note)
  VALUES (p_activity_id, v_uid, v_nick, v_avatar, v_level, v_gender, v_status, v_wait_no, v_act.fee_cents, v_pay, p_note)
  RETURNING id INTO v_reg_id;
  RETURN jsonb_build_object('id', v_reg_id, 'status', v_status, 'message', v_msg, 'waitlist_no', v_wait_no, 'pay_status', v_pay, 'amount_cents', v_act.fee_cents);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.cancel_my_registration(p_registration_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid text := auth.uid(); v_reg public.registrations%ROWTYPE; v_act public.activities%ROWTYPE; v_pay text; v_msg text;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再操作'; END IF;
  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '报名记录不存在'; END IF;
  IF v_reg.user_id <> v_uid THEN RAISE EXCEPTION '只能取消本人的报名'; END IF;
  IF v_reg.status = 'cancelled' THEN RETURN jsonb_build_object('status', 'cancelled', 'message', '该报名已取消，无需重复操作'); END IF;
  SELECT * INTO v_act FROM public.activities WHERE id = v_reg.activity_id FOR UPDATE;
  IF v_reg.status = 'confirmed' AND v_act.start_time <= now() + interval '24 hours' THEN
    RAISE EXCEPTION '距开场不足 24 小时，自助取消已关闭；请联系群主处理';
  END IF;
  IF v_reg.pay_status = 'paid' THEN
    INSERT INTO public.refunds (registration_id, activity_id, user_id, amount_cents, reason, status)
    VALUES (v_reg.id, v_reg.activity_id, v_reg.user_id, v_reg.amount_cents, '球友自助取消报名（已收款，待线下退还）', 'pending_offline') ON CONFLICT DO NOTHING;
    v_pay := 'refund_pending'; v_msg := '已取消报名。退款对账单已生成，请联系群主线下退还已缴费用';
  ELSIF v_reg.pay_status = 'free' THEN
    v_pay := 'free'; v_msg := '已取消报名';
  ELSE
    v_pay := 'unpaid_closed'; v_msg := '已取消报名';
  END IF;
  UPDATE public.registrations SET status = 'cancelled', waitlist_no = NULL, cancel_reason = '本人自助取消', pay_status = v_pay, updated_at = now() WHERE id = v_reg.id;
  PERFORM public._promote_waitlist(v_reg.activity_id);
  RETURN jsonb_build_object('status', 'cancelled', 'pay_status', v_pay, 'message', v_msg);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.owner_cancel_registration(p_registration_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_uid text := auth.uid(); v_reg public.registrations%ROWTYPE; v_act public.activities%ROWTYPE; v_pay text;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再操作'; END IF;
  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '报名记录不存在'; END IF;
  SELECT * INTO v_act FROM public.activities WHERE id = v_reg.activity_id FOR UPDATE;
  IF NOT (v_act.owner_id = v_uid OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = v_act.club_id AND c.owner_id = v_uid)) THEN
    RAISE EXCEPTION '只有活动所属群主可以执行此操作';
  END IF;
  IF v_reg.status = 'cancelled' THEN RETURN jsonb_build_object('status', 'cancelled', 'message', '该报名已是取消状态'); END IF;
  IF v_reg.pay_status = 'paid' THEN
    INSERT INTO public.refunds (registration_id, activity_id, user_id, amount_cents, reason, status)
    VALUES (v_reg.id, v_reg.activity_id, v_reg.user_id, v_reg.amount_cents, '群主取消报名（已收款，待线下退还）', 'pending_offline') ON CONFLICT DO NOTHING;
    v_pay := 'refund_pending';
  ELSE
    v_pay := CASE WHEN v_reg.pay_status = 'free' THEN 'free' ELSE 'unpaid_closed' END;
  END IF;
  UPDATE public.registrations SET status = 'cancelled', waitlist_no = NULL, cancel_reason = '群主取消', pay_status = v_pay, updated_at = now() WHERE id = v_reg.id;
  PERFORM public._promote_waitlist(v_reg.activity_id);
  RETURN jsonb_build_object('status', 'cancelled', 'pay_status', v_pay, 'message', '已取消该球友报名');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.owner_set_offline_pay(p_registration_id bigint, p_paid boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE v_uid text := auth.uid(); v_reg public.registrations%ROWTYPE; v_act public.activities%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再操作'; END IF;
  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '报名记录不存在'; END IF;
  SELECT * INTO v_act FROM public.activities WHERE id = v_reg.activity_id FOR UPDATE;
  IF NOT (v_act.owner_id = v_uid OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = v_act.club_id AND c.owner_id = v_uid)) THEN
    RAISE EXCEPTION '只有活动所属群主可以执行此操作';
  END IF;
  IF v_reg.status <> 'confirmed' THEN RAISE EXCEPTION '只能为正式报名的记录标记收款'; END IF;
  IF v_act.fee_cents <= 0 THEN RAISE EXCEPTION '免费活动无需标记收款'; END IF;
  IF v_reg.pay_status NOT IN ('unpaid', 'paid') THEN RAISE EXCEPTION '当前缴费状态不支持标记收款'; END IF;
  UPDATE public.registrations SET pay_status = CASE WHEN p_paid THEN 'paid' ELSE 'unpaid' END, updated_at = now() WHERE id = v_reg.id;
  RETURN jsonb_build_object('message', CASE WHEN p_paid THEN '已标记为已收款' ELSE '已标记为未收款' END, 'pay_status', CASE WHEN p_paid THEN 'paid' ELSE 'unpaid' END);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.owner_mark_refund_offline_done(p_refund_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE v_uid text := auth.uid(); v_refund public.refunds%ROWTYPE; v_act public.activities%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再操作'; END IF;
  SELECT * INTO v_refund FROM public.refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '退款对账单不存在'; END IF;
  SELECT * INTO v_act FROM public.activities WHERE id = v_refund.activity_id FOR UPDATE;
  IF NOT (v_act.owner_id = v_uid OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = v_act.club_id AND c.owner_id = v_uid)) THEN
    RAISE EXCEPTION '只有活动所属群主可以执行此操作';
  END IF;
  IF v_refund.status = 'offline_done' THEN RETURN jsonb_build_object('status', 'offline_done', 'message', '该退款已标记为已退还'); END IF;
  UPDATE public.refunds SET status = 'offline_done', updated_at = now() WHERE id = v_refund.id;
  UPDATE public.registrations SET pay_status = 'refunded', updated_at = now() WHERE id = v_refund.registration_id;
  RETURN jsonb_build_object('status', 'offline_done', 'message', '已标记线下退还');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.cancel_activity(p_activity_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $fn$
DECLARE v_uid text := auth.uid(); v_act public.activities%ROWTYPE; v_cnt integer := 0;
BEGIN
  IF v_uid IS NULL OR v_uid = '' THEN RAISE EXCEPTION '请先登录后再操作'; END IF;
  SELECT * INTO v_act FROM public.activities WHERE id = p_activity_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '活动不存在'; END IF;
  IF NOT (v_act.owner_id = v_uid OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = v_act.club_id AND c.owner_id = v_uid)) THEN
    RAISE EXCEPTION '只有活动所属群主可以取消整场活动';
  END IF;
  IF v_act.status = 'cancelled' THEN RETURN jsonb_build_object('message', '活动已是取消状态', 'cancelled_count', 0); END IF;
  UPDATE public.activities SET status = 'cancelled', updated_at = now() WHERE id = p_activity_id;
  INSERT INTO public.refunds (registration_id, activity_id, user_id, amount_cents, reason, status)
  SELECT r.id, r.activity_id, r.user_id, r.amount_cents, '整场活动取消（已收款，待线下退还）', 'pending_offline'
  FROM public.registrations r WHERE r.activity_id = p_activity_id AND r.status = 'confirmed' AND r.pay_status = 'paid'
    AND NOT EXISTS (SELECT 1 FROM public.refunds rf WHERE rf.registration_id = r.id AND rf.status = 'pending_offline');
  UPDATE public.registrations SET status = 'cancelled', waitlist_no = NULL, cancel_reason = '整场活动取消',
    pay_status = CASE WHEN pay_status = 'paid' THEN 'refund_pending' WHEN pay_status = 'free' THEN 'free' ELSE 'unpaid_closed' END,
    updated_at = now() WHERE activity_id = p_activity_id AND status IN ('confirmed', 'waitlist');
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  RETURN jsonb_build_object('message', '整场活动已取消，共处理 ' || v_cnt || ' 条报名记录；已线下收款的费用请在线下退款待办中退还。', 'cancelled_count', v_cnt);
END;
$fn$;

-- 撤销 PUBLIC / anon 执行权，仅授予已登录用户 authenticated
REVOKE EXECUTE ON FUNCTION public.ensure_my_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_my_profile() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.upsert_my_profile(text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_my_profile(text, text, text, text, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.enroll_activity(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enroll_activity(bigint, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.cancel_my_registration(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_registration(bigint) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.owner_cancel_registration(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_cancel_registration(bigint) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.owner_set_offline_pay(bigint, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_set_offline_pay(bigint, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.owner_mark_refund_offline_done(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_mark_refund_offline_done(bigint) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.cancel_activity(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_activity(bigint) TO authenticated;

-- 通知 PostgREST 重新加载 schema 缓存
SELECT pg_notify('pgrst', 'reload schema');
